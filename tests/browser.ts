import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import sharp from "sharp";
import { books, today } from "../src/domain/common";

const origin = "http://127.0.0.1:3213";
const server = spawn(
  process.execPath,
  ["--import", "tsx", "scripts/local.ts", "--test", ...process.argv.slice(2)],
  { stdio: "inherit" },
);
try {
  let ready = false;
  for (let i = 0; i < 140; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, "브라우저 테스트 서버 시작 실패");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
    p.setDefaultTimeout(6000);
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const button = (name: string) =>
      p.getByRole("button", { name, exact: true });
    const heading = (name: string) =>
      p.getByRole("heading", { name, exact: true }).waitFor();
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    // The local server pins NEXT_PUBLIC_APP_ORIGIN to 127.0.0.1, but users also open localhost.
    const local = origin.replace("127.0.0.1", "localhost");
    await p.goto(local);
    await p.locator("[name=name]").fill("강도윤");
    await p.locator("[name=password]").fill("reading1234");
    await button("로그인").click();
    await heading("강도윤님, 반가워요!");
    await p.reload();
    await heading("강도윤님, 반가워요!");
    assert.equal((await p.request.get(local + "/api/state")).status(), 200);
    assert.equal((await p.request.get(origin + "/api/state")).status(), 401);
    await button("내 정보").click();
    await button("로그아웃").click();
    await heading("성경읽기 로그인");
    console.log(
      "localhost 로그인 → 새로고침 → 호스트별 세션 분리 → 로그아웃 확인",
    );
    await p.goto(origin);
    await p.locator("[name=name]").fill("강도윤");
    await p.locator("[name=password]").fill("reading1234");
    await button("로그인").click();
    await heading("강도윤님, 반가워요!");
    await fits();
    assert.equal(await button("관리").count(), 0);
    // The hosted site's badge intercepts taps in the bottom-right 202 x 64px.
    await p.evaluate(() => {
      const badge = document.createElement("iframe");
      badge.id = "nl-badge-frame";
      badge.style.cssText =
        "position:fixed;bottom:0;right:0;width:202px;height:64px;z-index:99999";
      document.body.append(badge);
    });
    for (const width of [320, 375, 390, 768, 900, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
      assert.ok(await button("내 프로필").locator(".avatarArt").isVisible());
      assert.ok(
        await p.evaluate(() =>
          [...document.querySelectorAll("nav button,footer button")].every(
            (el) => {
              const b = el.getBoundingClientRect();
              return (
                b.top >= innerHeight ||
                el.contains(
                  document.elementFromPoint(
                    b.left + b.width / 2,
                    b.top + b.height / 2,
                  ),
                )
              );
            },
          ),
        ),
        width + "px 메뉴와 새로고침 버튼을 가리는 영역이 있습니다.",
      );
    }
    const calls: string[] = [];
    p.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/") && path !== "/api/photo") calls.push(path);
    });
    let resume!: () => void;
    const delayed = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await p.route(
      "**/api/rankings*",
      async (route) => {
        await delayed;
        await route.continue();
      },
      { times: 1 },
    );
    for (let pass = 0; pass < 5; pass++) {
      await button("순위").click();
      if (pass === 0) {
        await p.locator(".pagePending").waitFor();
        assert.equal(await button("순위").getAttribute("aria-current"), "page");
        assert.equal(await button("읽기 기록하기").isVisible(), false);
        await fits();
        if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
          await p.screenshot({ path: ".local/page-pending.png" });
        resume();
      }
      await heading("월별 부서 순위");
      await button("계획").click();
      await heading("읽기 계획");
      assert.equal(await button("계획 편집").count(), 0);
      await button("내 읽기표").click();
      await heading("장별 읽기표");
      await button("홈").click();
      await heading("강도윤님, 반가워요!");
    }
    assert.deepEqual(calls, ["/api/rankings", "/api/plans", "/api/reading"]);
    console.log(
      "메뉴 이동 20회, 최초 화면별 조회 3회, 재방문 조회 0회 및 대기 화면 확인",
    );
    calls.length = 0;
    await button("내 읽기표").click();
    await heading("장별 읽기표");
    await heading("읽기 기록");
    assert.equal(await p.locator(".daily,main textarea").count(), 0);
    assert.ok(
      await p
        .locator(".summary .progress")
        .textContent()
        .then((v) => v?.includes("%")),
    );
    assert.deepEqual(
      await p
        .locator(
          "main .summary, main .chapterPanel, main section:has(>div>h2:text-is('읽기 기록'))",
        )
        .evaluateAll((els) =>
          els.map((el) =>
            el.classList.contains("summary")
              ? "진도"
              : el.classList.contains("chapterPanel")
                ? "장"
                : "이력",
          ),
        ),
      ["진도", "장", "이력"],
    );
    await button("읽기표 목록").click();
    await button("읽기표 추가").waitFor();
    calls.length = 0;
    await p.locator("#nl-badge-frame").evaluate((el) => el.remove());
    await button("읽기표 추가").click();
    await p.locator("dialog input[name=name]").fill("저녁 묵상");
    await button("읽기표 추가하기").click();
    await heading("저녁 묵상");
    const draft = p.locator(".chapterPanel textarea[name=reflection]");
    const field = p.locator("dialog textarea[name=reflection]");
    const saveReading = button("한 번에 저장");
    assert.equal(
      (await (await p.request.get(origin + "/api/state")).json()).sheets.length,
      1,
    );
    await button("창세기 1장 0회").click();
    await button("창세기 4장 0회").click();
    await button("창세기 4장 1회 차감").click();
    await fits();
    await button("범위 선택").click();
    await p.locator("input[name=to]").fill("3");
    assert.equal(await field.count(), 0);
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/reading-range.png" });
    await button("선택에 추가").click();
    assert.equal(
      await p.locator(".chapter button[data-pending=true]").count(),
      3,
    );
    await p.getByLabel("성경 바로 선택").selectOption("40");
    await button("마태복음 1장 0회").click();
    await button("마태복음 5장 0회").click();
    const firstDay = today().slice(0, 4) + "-01-01";
    await p.locator(".inlineDate:not(.dailyDate) input").fill(firstDay);
    await p.locator(".reviewSelection").click();
    await p.getByText("1–3장", { exact: true }).waitFor();
    await fits();
    for (const width of [320, 390, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
      const bar = await p.locator(".selectionBar").boundingBox();
      const nav = await p.locator("nav").boundingBox();
      assert.ok(bar && nav && (width > 900 || bar.y + bar.height <= nav.y));
    }
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS) {
      await p
        .locator(".chapterPanel")
        .first()
        .evaluate((el) => el.closest(".book")?.scrollIntoView());
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local/reading-batch.png" });
    }
    await p.locator(".selectionList button").first().click();
    await button("창세기 1장 1회").waitFor();
    p.once("dialog", (dialog) => void dialog.dismiss());
    await button("순위").click();
    await heading("저녁 묵상");
    assert.deepEqual(calls, []);
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    await p.getByText("창세기 1–3장", { exact: true }).waitFor();
    assert.deepEqual(calls, ["/api/change"]);
    assert.equal(
      await p.locator("article small").filter({ hasText: firstDay }).count(),
      3,
    );
    console.log(
      "번호 추가 · 차감 · 범위와 두 권 편집 중 요청 0회, 5장 저장 1회 · 추가 조회 0회 확인",
    );
    await p.locator(".inlineDate:not(.dailyDate) input").fill(today());
    await button("창세기 4장 0회").click();
    await button("초기화").click();
    assert.equal(
      await button("창세기 4장 0회").getAttribute("data-pending"),
      "false",
    );
    assert.equal(await saveReading.count(), 0);
    calls.length = 0;
    for (const n of [1, 2, 3]) await button("창세기 1장 " + n + "회").click();
    await button("창세기 1장 4회").waitFor();
    await button("창세기 1장 1회 차감").click();
    await button("창세기 1장 3회").waitFor();
    await p.locator(".reviewSelection").click();
    await p.getByText("1장 × 2회", { exact: true }).waitFor();
    await p.locator(".reviewSelection").click();
    assert.deepEqual(calls, []);
    assert.equal(
      (await (await p.request.get(origin + "/api/state")).json()).ownerStats
        .total,
      5,
    );
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS) {
      await p.locator(".toast").waitFor({ state: "hidden" });
      await p
        .locator(".chapterPanel")
        .first()
        .evaluate((el) => el.closest("section")?.scrollIntoView());
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local/reading-input.png" });
    }
    // Simulate a lost response after a successful commit and a manual retry.
    await p.route(
      "**/api/change*",
      async (route) => {
        assert.ok((await route.fetch()).ok());
        await route.fulfill({ status: 503, json: { error: "저장 응답 지연" } });
      },
      { times: 1 },
    );
    await saveReading.click();
    await p.getByRole("alert").waitFor();
    assert.equal(
      await button("창세기 1장 3회").getAttribute("data-pending"),
      "true",
    );
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    await button("창세기 1장 3회").waitFor();
    await p.reload();

    await p.getByText("창세기 1장 · 2회", { exact: true }).waitFor();
    console.log(
      "같은 장 3회 추가 후 1회 차감, 응답 유실 재시도와 새로고침 뒤에도 2회만 추가",
    );
    await button("창세기 1장 3회").waitFor();
    calls.length = 0;
    assert.equal(await button("기록 수정").count(), 0);
    assert.equal(await button("취소").count(), 0);
    const row = p.locator("article").filter({ hasText: "창세기 1–3장" });
    assert.equal(await row.locator(".reflection").count(), 0);
    await button("창세기 1장 1회 차감").click();
    await button("창세기 1장 2회").waitFor();
    await button("창세기 1장 1회 차감").click();
    await button("창세기 1장 1회").waitFor();
    await button("창세기 2장 1회 차감").click();
    await button("창세기 2장 0회").waitFor();
    assert.ok(await button("창세기 2장 1회 차감").isDisabled());
    await button("창세기 2장 0회").click();
    await button("창세기 2장 1회").waitFor();
    await button("창세기 2장 1회 차감").click();
    await fits();
    await button("설정").click();
    await p.locator("dialog [name=name]").fill("수정한 저녁 묵상");
    await button("변경 목록에 추가").click();
    await heading("수정한 저녁 묵상");
    assert.deepEqual(calls, []);

    await button("창세기 3장 1회").click();
    await button("읽기표 목록").click();
    await heading("내 읽기표");
    const oldSheet = p
      .locator("article")
      .filter({ hasText: "성경 일독" })
      .filter({ hasText: "읽기표 열기" });
    await oldSheet.getByText("읽기표 열기").click();
    await button("창세기 9장 0회").click();
    await button("읽기표 목록").click();
    await heading("내 읽기표");
    await p
      .locator(".reviewSelection")
      .getByText("3회 차감", { exact: true })
      .waitFor();
    assert.equal(calls.filter((v) => v === "/api/change").length, 0);
    const pending = await (await p.request.get(origin + "/api/state")).json();
    assert.equal(pending.ownerStats.total, 7);

    assert.ok(
      pending.sheets.some((s: { name: string }) => s.name === "저녁 묵상"),
    );
    await p.locator(".reviewSelection").click();
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/mixed-reading.png" });
    calls.length = 0;
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    assert.deepEqual(calls, ["/api/change"]);
    await p.getByText("창세기 9장", { exact: true }).waitFor();
    await row.getByText("수정한 저녁 묵상", { exact: false }).waitFor();
    console.log(
      "여러 읽기표 · 장별 추가, 차감, 이름 변경 후 최종 저장 1회 확인",
    );
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS) {
      await p.reload();
      await row.waitFor();
      await p.screenshot({ path: ".local/reading-history.png" });
    }
    const state = async () =>
      await (await p.request.get(origin + "/api/state")).json();
    const d = await state();
    assert.equal(d.ownerStats.count, 5);
    assert.equal(d.ownerStats.total, 6);
    assert.equal(d.sheets.length, 2);
    assert.equal(d.members.length, 0);
    assert.equal(
      d.entries
        .filter((e: { delta: number }) => e.delta < 0)
        .reduce(
          (
            n: number,
            e: { delta: number; chapter: number; end_chapter: number },
          ) => n + e.delta * (e.end_chapter - e.chapter + 1),
          0,
        ),
      -3,
    );
    assert.equal(await row.locator(".reflection").count(), 0);
    assert.ok(
      d.entries.every(
        (e: { reflection: string | null }) => e.reflection === null,
      ),
    );
    console.log(
      "회원 로그인 → 읽기표 생성 → 여러 장 선택 → 반복 → 새로고침 → 횟수 차감 확인",
    );
    const toggleArchive = async (name: string) => {
      await button(name + " 설정").click();
      await p.locator("dialog .toggle").click();
      await button("변경 목록에 추가").click();
      await p.locator("dialog").waitFor({ state: "detached" });
    };
    const isArchived = async (archived: boolean) => {
      const { sheets } = await state();
      assert.equal(sheets.length, 2);
      assert.ok(
        sheets.every((s: { archived: boolean }) => s.archived === archived),
      );
    };
    calls.length = 0;
    await toggleArchive("성경 일독");
    await toggleArchive("수정한 저녁 묵상");
    await isArchived(false);
    assert.deepEqual(calls, []);
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    assert.deepEqual(calls, ["/api/change"]);
    await isArchived(true);
    // Exercise the shortcut on a mission day regardless of the local seed year.
    await p.route(
      "**/api/home*",
      async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        const day = today(new Date(data.updated));
        data.plan = {
          ...data.plan,
          days: { [day]: [{ book: 1, start: 1, end: 3 }] },
        };
        data.commentCounts = { [day]: 8 };
        await route.fulfill({ response, json: data });
      },
      { times: 1 },
    );
    await button("홈").click();
    await heading("오늘 읽을 말씀");
    await button("묵상 댓글 8").waitFor();
    await p.locator(".hero .substats").waitFor();
    await button("읽기표 만들기").click();
    await p.locator("dialog input[name=name]").fill("임시 표");
    calls.length = 0;
    await button("읽기표 추가하기").click();
    await button("창세기 1장 0회").click();
    p.once("dialog", (dialog) => void dialog.accept());
    await button("초기화").click();
    await heading("내 읽기표");
    await isArchived(true);
    assert.equal(calls.filter((v) => v === "/api/change").length, 0);
    calls.length = 0;
    await toggleArchive("성경 일독");
    await toggleArchive("수정한 저녁 묵상");
    await isArchived(true);
    assert.deepEqual(calls, []);
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    await isArchived(false);
    assert.deepEqual(calls, ["/api/change"]);
    console.log(
      "두 표 보관 · 복원 각각 일괄 저장 1회, 홈에서 새 표와 선택 장 초기화 시 쓰기 0회 확인",
    );
    const wrong = await p.request.post(origin + "/api/change", {
      headers: { Origin: origin },
      data: {
        requestId: crypto.randomUUID(),
        command: { type: "year", year: d.year, closed: true },
      },
    });
    assert.equal(wrong.status(), 403);
    const csrf = await p.request.post(origin + "/api/logout", {
      headers: { Origin: "https://example.com" },
      data: {},
    });
    assert.equal(csrf.status(), 403);
    await button("순위").click();
    await heading("월별 부서 순위");
    assert.equal(await button("부서").count(), 0);
    assert.equal(
      (await p.request.get(origin + "/api/comment-stats")).status(),
      403,
    );
    assert.equal(
      (
        await p.request.get(origin + "/api/state?screen=comment-stats")
      ).status(),
      403,
    );
    await button("계획").click();
    await heading("읽기 계획");
    assert.equal(await button("묵상 댓글 집계").count(), 0);
    await button("순위").click();
    await heading("월별 부서 순위");
    await p.getByLabel("조회 월").selectOption("1");
    await p.getByText(/년 1월에 읽은/).waitFor();
    await fits();
    await button("홈").click();
    await button("아바타 꾸미기").click();
    await heading("아바타 꾸미기");
    const tile = (name: string) =>
      p.locator(".avTile").filter({ hasText: name });
    assert.equal(d.wallet.chapters, 6);
    await button("랜덤 5P").click();
    await heading("랜덤 꾸미기");
    await p.locator("dialog").getByText("1P", { exact: true }).waitFor();
    await button("닫기").click();
    assert.equal((await state()).wallet.randomSpent, 0);
    await button("포인트 내역 6P").click();
    await heading("내 포인트");
    await button("확인").click();
    calls.length = 0;
    await tile("포근한 양").click();
    await tile("다니엘과 사자").click();
    await button("소품").click();
    await tile("아기 사자").click();
    await button("배경").click();
    await tile("별빛 베들레헴").click();
    assert.ok(await button("35P 부족해요").isDisabled());
    for (const width of [320, 390, 768, 920, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
    }
    await button("원래대로").click();
    await button("의상").click();
    await tile("왕비 에스더").click();
    assert.ok(await button("6P 부족해요").isDisabled());
    await tile("목동 다윗").click();
    await button("소품").click();
    await tile("올리브 가지").click();
    await button("얼굴").click();
    await button("윙크").click();
    if ((await button("동그란 안경").getAttribute("aria-pressed")) !== "true")
      await button("동그란 안경").click();
    for (const width of [320, 390, 768, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
    }
    await button("구매하고 저장 · 5P").click();
    await heading("아이템 구매");
    assert.deepEqual(calls, []);
    await button("5P 사용하고 저장").click();
    await button("포인트 내역 1P").waitFor();
    assert.ok(await button("랜덤 5P").isDisabled());
    assert.deepEqual(calls, ["/api/change"]);
    await p.reload();
    await heading("아바타 꾸미기");
    await button("내 옷장").click();
    await tile("목동 다윗").getByText("보유").waitFor();
    assert.equal(await tile("왕비 에스더").count(), 0);
    const bought = await state();
    assert.equal(bought.me.avatar.outfit, "david");
    assert.equal(bought.me.avatar.prop, "sprig");
    assert.equal(bought.me.avatar.expression, 2);
    assert.equal(bought.me.avatar.glasses, true);
    assert.equal(bought.wallet.spent, 5);
    await tile("하늘 셔츠").click();
    await button("아바타 저장").click();
    await p.locator(".avSave:disabled").waitFor();
    await tile("목동 다윗").click();
    await button("아바타 저장").click();
    await p.locator(".avSave:disabled").waitFor();
    assert.equal((await state()).wallet.spent, 5);
    console.log(
      "아바타 시착 쓰기 0회 · 잔액 부족 · 구매 저장 1회 · 새로고침 · 무료 재착용 확인",
    );
    await button("내 프로필").click();
    await heading("내 정보");
    const headerProfile = button("내 프로필").locator(".avatar");
    const profile = button("내 아바타 편집").locator(".avatar");
    for (const width of [320, 375, 390, 768, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
      assert.ok(await headerProfile.locator(".avatarArt").isVisible());
      assert.ok(await profile.locator(".avatarArt").isVisible());
    }
    await p.reload();
    await profile.locator(".avatarArt").waitFor();
    await p
      .getByRole("searchbox", { name: "변경 이력 검색" })
      .fill("읽기 추가");
    await p.locator(".log").first().waitFor();
    assert.ok(await p.locator(".log .avatarArt").first().isVisible());
    assert.equal(await p.locator(".log .reflection").count(), 0);
    await p.locator("input[type=file]").setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 90, height: 90, channels: 3, background: "#448877" },
      })
        .png()
        .toBuffer(),
    });
    await p
      .locator(".photo img")
      .evaluate((img: HTMLImageElement) => img.decode());
    assert.ok((await state()).me.photo);
    assert.ok(await profile.locator(".avatarArt").isVisible());
    const toggleAvatar = async () => {
      await button("내 아바타 편집").click();
      await button("프로필에 사용").click();
      await button("아바타 저장").click();
      await p.locator(".avSave:disabled").waitFor();
      await button("내 정보").click();
      await heading("내 정보");
    };
    await toggleAvatar();
    assert.equal(await profile.locator(".avatarArt").count(), 0);
    await profile
      .locator("img")
      .evaluate((img: HTMLImageElement) => img.decode());
    await headerProfile
      .locator("img")
      .evaluate((img: HTMLImageElement) => img.decode());
    await toggleAvatar();
    await profile.locator(".avatarArt").waitFor();
    assert.ok(await headerProfile.locator(".avatarArt").isVisible());
    assert.equal((await state()).wallet.spent, 5);
    console.log(
      "상단·내 정보 아바타, 사진 등록 후 유지 및 표시 전환, 새로고침 확인",
    );
    console.log(
      "권한 거절 · 타 출처 요청 차단 · S3 서명 업로드 → WebP 변환 → 재조회 확인",
    );
    await button("로그아웃").click();
    await heading("성경읽기 로그인");
    assert.equal((await p.request.get(origin + "/api/state")).status(), 401);
    await p.locator("[name=name]").fill("이은혜");
    await p.locator("[name=password]").fill("reading1234");
    await button("로그인").click();
    await button("부서").click();
    await button("묵상 댓글 집계").click();
    await heading("묵상 댓글 집계");
    await p
      .locator(".commentPeople li")
      .filter({ hasText: "강도윤" })
      .locator(".avatarArt")
      .waitFor();
    await p
      .locator(".commentGroups button")
      .filter({ hasText: "기쁨부" })
      .click();
    assert.ok((await p.locator(".commentPeople li").count()) > 0);
    assert.equal(
      await p
        .locator(".commentPeople li")
        .filter({ hasText: "동행부" })
        .count(),
      0,
    );
    await button("부서 현황").click();
    await p
      .getByRole("button", { name: /동행부/ })
      .first()
      .click();
    await button("강도윤").locator(".avatarArt").waitFor();
    await button("강도윤").click();
    await heading("강도윤님의 읽기표");
    await p.locator(".highlight .avatarArt").waitFor();
    assert.equal(await p.locator(".reflection").count(), 0);
    await p.getByText("읽기표 열기", { exact: true }).first().click();
    await heading("장별 읽기표");
    assert.equal(await draft.count(), 0);
    calls.length = 0;
    assert.equal(await button("날짜 수정").count(), 0);
    assert.equal(await button("설정").count(), 0);
    assert.ok(await button("창세기 5장 0회").isDisabled());
    await button("계획").click();
    await heading("읽기 계획");
    await p.getByLabel("연도", { exact: true }).selectOption("2027");
    await heading("2027 청년회 성경 1독");
    await p.getByLabel("계획 월").selectOption("1");
    await p.getByText("창세기 1–3장", { exact: true }).waitFor();
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/youth-plan.png" });
    assert.equal(await button("날짜 선택 삭제").count(), 0);
    await button("1월 2일 편집").click();
    assert.ok(await button("범위 1 삭제").isDisabled());
    await p.locator('dialog input[name="title"]').fill("동행부 함께 읽기");
    await p.getByLabel("마지막 장").fill("2");
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/youth-plan-edit.png" });
    await button("계획 저장").click();
    await heading("동행부 함께 읽기");
    await p.getByText("창세기 1–2장", { exact: true }).waitFor();
    assert.equal(await button("공통 계획으로 돌아가기").count(), 0);
    assert.equal(await button("날짜 선택 삭제").count(), 0);
    await button("홈").click();
    await heading("이은혜님, 반가워요!");
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/youth-home.png" });
    await button("내 정보").click();
    await button("로그아웃").click();
    console.log("임원의 부서 계획 편집 허용, 날짜 삭제와 공통 복귀 차단 확인");
    await button("예시 데이터로 둘러보기").click();
    await p.setViewportSize({ width: 320, height: 812 });
    await button("계획").click();
    await heading("읽기 계획");
    const planYear = p.getByLabel("연도", { exact: true });
    const previousYear = await planYear.inputValue();
    await planYear.selectOption("2027");
    await heading("2027 청년회 성경 1독");
    await p.getByLabel("계획 관리 대상").selectOption({ label: "동행부" });
    await heading("동행부 함께 읽기");
    const monthPicker = p.getByLabel("계획 월");
    await monthPicker.selectOption("1");
    calls.length = 0;
    await button("날짜 선택 삭제").click();
    assert.ok(await button("0일 삭제").isDisabled());
    await button("이달 전체 선택").click();
    assert.equal(await p.locator(".planChoice[aria-pressed=true]").count(), 30);
    await fits();
    await button("이달 선택 해제").click();
    assert.ok(await button("0일 삭제").isDisabled());
    const jan2 = p.getByRole("button", { name: /^1월 2일 선택/ });
    await jan2.click();
    await button("취소").click();
    await button("날짜 선택 삭제").click();
    assert.equal(await jan2.getAttribute("aria-pressed"), "false");
    await jan2.click();
    await monthPicker.selectOption("2");
    await p.getByRole("button", { name: /^2월 1일 선택/ }).click();
    await button("2일 삭제").click();
    await heading("선택한 날짜를 삭제할까요?");
    assert.deepEqual(
      await p.locator(".planDeletePreview b").allTextContents(),
      ["1월 2일", "2월 1일"],
    );
    await fits();
    await p.locator("dialog").getByRole("button", { name: "닫기" }).click();
    await monthPicker.selectOption("1");
    assert.equal(await jan2.getAttribute("aria-pressed"), "true");
    await p.setViewportSize({ width: 390, height: 812 });
    await button("2일 삭제").click();
    assert.deepEqual(calls, []);
    await button("2일 삭제 확정").click();
    await button("날짜 선택 삭제").waitFor();
    assert.deepEqual(calls, ["/api/change"]);
    await monthPicker.selectOption("1");
    assert.equal(await button("1월 2일 편집").count(), 0);
    await monthPicker.selectOption("2");
    assert.equal(await button("2월 1일 편집").count(), 0);
    await button("2월 2일 편집").waitFor();
    await button("공통 계획으로 돌아가기").click();
    await button("공통 계획 적용").click();
    await heading("2027 청년회 성경 1독");
    await monthPicker.selectOption("1");
    await button("1월 2일 편집").waitFor();
    await planYear.selectOption(previousYear);
    console.log(
      "슈퍼 관리자 날짜 일괄 삭제, 월 전체 선택·월 이동·취소, 확정 요청 1회 및 공통 복귀 확인",
    );
    await p.setViewportSize({ width: 1280, height: 800 });
    await button("관리").click();
    await heading("청년회 관리");
    assert.equal(await p.locator(".managed .avatarArt").count(), 16);
    await fits();
    await button("회원 등록").click();
    await p.locator("dialog [name=name]").fill("새회원");
    await p.locator("dialog [name=password]").fill("newuser123");
    await button("저장").click();
    await p.getByText("새회원", { exact: true }).first().waitFor();
    await button("부서").click();
    await button("부서 추가").click();
    await p.locator("dialog [name=name]").fill("화평부");
    await button("저장").click();
    await p.locator("dialog").waitFor({ state: "detached" });
    assert.ok(
      (await state()).departments.some(
        (t: { name: string }) => t.name === "화평부",
      ),
    );
    await p.getByText("화평부", { exact: true }).first().waitFor();
    await fits();
    // New comments use an open mission. Backdated reading uses the same passages in a past year.
    const current = Number(today().slice(0, 4));
    const previous = Math.min(2025, current - 1),
      discussion = Math.max(2028, current + 1);
    const setup = async (command: object) => {
      const r = await p.request.post(origin + "/api/change", {
        headers: { Origin: origin },
        data: { command, requestId: crypto.randomUUID() },
      });
      assert.equal(r.status(), 200);
    };
    for (const year of [discussion, previous]) {
      await setup({ type: "year", year, closed: false });
      await setup({
        type: "plan",
        year,
        department: null,
        title: "겨울 계획",
        version: null,
        days: {
          [year + "-01-31"]: [
            { book: 1, start: 49, end: 50 },
            { book: 2, start: 1, end: 2 },
          ],
          [year + "-02-01"]: [{ book: 2, start: 3, end: 5 }],
        },
      });
    }
    const hero = p.locator(".hero");
    async function homeWithoutMission() {
      const bar = hero.getByRole("progressbar");
      await bar.waitFor();
      assert.equal(
        (await hero.locator(".baseline strong").textContent())?.trim(),
        (await bar.getAttribute("aria-valuenow")) + "%",
      );
      assert.match(
        await hero.locator(".baseline span").innerText(),
        /\/ 1,189장/,
      );
      assert.match(
        await hero.locator(".substats").innerText(),
        /구약[\s\S]*929[\s\S]*신약[\s\S]*260/,
      );
      assert.equal(await hero.locator("h2, .dailyTitle, .muted").count(), 0);
      assert.equal(await hero.getByRole("button").count(), 1);
      assert.equal(
        await hero.getByRole("button", { name: /묵상 댓글/ }).count(),
        0,
      );
      await fits();
    }
    // Old menu links included the previous year even without a manual choice.
    const yearPicker = p.getByRole("combobox", { name: "연도", exact: true });
    await p.goto(origin + "/?year=" + previous + "&month=12");
    assert.equal(await yearPicker.inputValue(), String(current));
    assert.equal(new URL(p.url()).search, "");
    await yearPicker.selectOption(String(previous));
    await p.locator("main.page:not([hidden])").waitFor();
    await p.goBack();
    await p.locator("main.page:not([hidden])").waitFor();
    assert.equal(await yearPicker.inputValue(), String(current));
    for (const year of [discussion, previous]) {
      await yearPicker.selectOption(String(year));
      await p.locator("main.page:not([hidden])").waitFor();
      assert.equal(await yearPicker.inputValue(), String(year));
      await homeWithoutMission();
      await button(
        year === discussion ? "읽기표 미리보기" : "읽기 기록하기",
      ).waitFor();
    }
    await p.reload();
    assert.equal(await yearPicker.inputValue(), String(current));
    console.log(
      "예전 주소, 뒤로 가기와 새로고침은 올해로 복원, 수동 연도 선택 확인",
    );

    // Keep a signed-in tab open through midnight in Seoul.
    const tab = await browser.newPage({
      storageState: await p.context().storageState(),
      timezoneId: "America/Los_Angeles",
    });
    tab.setDefaultTimeout(6000);
    const midnight = Date.parse(current + "-01-01T00:00:00+09:00");
    await tab.clock.install({ time: midnight - 60_000 });
    await tab.route(
      "**/api/home*",
      async (route) => {
        const response = await route.fetch({ url: origin + "/api/home" });
        const data = await response.json();
        data.updated = new Date(midnight - 60_000).toISOString();
        data.year = current - 1;
        data.years = [{ year: current - 1, closed: false }];
        await route.fulfill({ response, json: data });
      },
      { times: 1 },
    );
    await tab.goto(origin + "/?year=" + (current - 1) + "&month=12");
    const picker = tab.getByRole("combobox", { name: "연도", exact: true });
    assert.equal(await picker.inputValue(), String(current - 1));
    const refreshed = tab.waitForResponse("**/api/home", { timeout: 6000 });
    await tab.clock.fastForward(61_000);
    await refreshed;
    await picker.locator('option[value="' + current + '"]').waitFor({
      state: "attached",
    });
    assert.equal(await picker.inputValue(), String(current));
    assert.equal(new URL(tab.url()).search, "");
    await tab.close();
    console.log("열어 둔 홈 화면도 한국 시간 새해 자정에 자동 전환 확인");
    await p.route(
      "**/api/home*",
      async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.plan = null;
        await route.fulfill({ response, json: data });
      },
      { times: 1 },
    );
    await p.goto(origin);
    await homeWithoutMission();
    await button("읽기 기록하기").click();
    await heading("장별 읽기표");
    console.log(
      "오늘 미션이 있는 날은 본문과 댓글 유지, 없는 날은 전체·구약·신약 진도와 읽기표 바로가기 확인",
    );
    await p.goto(origin + "/plans?year=" + discussion);
    await heading("겨울 계획");
    await p.getByLabel("계획 월").selectOption("1");
    await p.getByText("창세기 49–50장, 출애굽기 1–2장").click();
    await heading("창세기 49–50장, 출애굽기 1–2장");
    const comment = p.getByRole("textbox", { name: "묵상 댓글", exact: true });
    const body = "말씀을 묵상하며\n감사한 일을 돌아봅니다.";
    for (const width of [320, 390, 1280, 375]) {
      await p.setViewportSize({ width, height: 812 });
      await fits();
    }
    await comment.fill("  ");
    assert.ok(await button("댓글 등록").isDisabled());
    calls.length = 0;
    await comment.fill(body);
    await button("댓글 등록").click();
    await p.locator(".missionComment p").waitFor();
    assert.deepEqual(calls, ["/api/change"]);
    await p.reload();
    await p.locator(".missionComment p").waitFor();
    assert.equal(await p.locator(".missionComment p").textContent(), body);
    const avatarMarkup = async (art: import("playwright").Locator) =>
      art.evaluate((svg) =>
        svg.innerHTML.replace(/id="[^"]+"|url\(#[^)]+\)/g, ""),
      );
    const firstAuthor = await avatarMarkup(
      p.locator(".missionComment .avatarArt"),
    );
    assert.equal(
      firstAuthor,
      await avatarMarkup(p.locator(".commentForm .avatarArt")),
    );
    assert.equal(
      firstAuthor,
      await avatarMarkup(headerProfile.locator(".avatarArt")),
    );
    const peer = await browser.newContext();
    try {
      const url = p.url();
      assert.equal(
        (
          await peer.request.get(
            origin + "/api/mission?day=" + discussion + "-01-31",
          )
        ).status(),
        401,
      );
      const friend = await peer.newPage();
      friend.setDefaultTimeout(6000);
      await friend.goto(origin);
      await friend.locator("[name=name]").fill("강도윤");
      await friend.locator("[name=password]").fill("reading1234");
      await friend.getByRole("button", { name: "로그인", exact: true }).click();
      await friend
        .getByRole("heading", { name: "강도윤님, 반가워요!" })
        .waitFor();
      await friend.goto(url);
      assert.equal(
        await friend.locator(".missionComment p").textContent(),
        body,
      );
      assert.equal(await friend.locator(".missionComment button").count(), 0);
      assert.equal(
        await avatarMarkup(friend.locator(".missionComment .avatarArt")),
        firstAuthor,
      );
      const secondLook = await avatarMarkup(
        friend.locator(".commentForm .avatarArt"),
      );
      assert.notEqual(firstAuthor, secondLook);
      assert.equal(
        secondLook,
        await avatarMarkup(
          friend
            .getByRole("button", { name: "내 프로필" })
            .locator(".avatarArt"),
        ),
      );
      await friend.getByRole("button", { name: "다음 미션" }).click();
      await friend.getByRole("heading", { name: "출애굽기 3–5장" }).waitFor();
      await friend
        .getByRole("textbox", { name: "묵상 댓글", exact: true })
        .fill("다른 달의 묵상");
      await friend.getByRole("button", { name: "댓글 등록" }).click();
      await friend.locator(".missionComment p").waitFor();
      assert.equal(
        await avatarMarkup(friend.locator(".missionComment .avatarArt")),
        secondLook,
      );
    } finally {
      await peer.close();
    }
    assert.equal(await comment.inputValue(), "");
    await p.getByText(/0장 완료 · 4장 남음/).waitFor();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS) {
      await p.setViewportSize({ width: 390, height: 1100 });
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: ".local/mission.png" });
      await p.setViewportSize({ width: 1280, height: 1150 });
      await p.screenshot({ path: ".local/mission-wide.png" });
      await p.setViewportSize({ width: 375, height: 812 });
    }
    const report = await browser.newPage({
      storageState: await p.context().storageState(),
    });
    report.setDefaultTimeout(6000);
    try {
      await report.goto(origin + "/plans?year=" + discussion + "&month=1");
      await report.getByRole("button", { name: "묵상 댓글 집계" }).click();
      await report.getByRole("heading", { name: "묵상 댓글 집계" }).waitFor();
      const scope = report.getByLabel("집계 기간");
      const totals = () =>
        report.locator(".commentSummary dd").allTextContents();
      const group = (text: string) =>
        report.locator(".commentGroups button").filter({ hasText: text });
      const names = report.locator(".commentPeople li");
      const size = await names.count();
      assert.equal(size, 17);
      assert.equal(await names.locator(".avatarArt").count(), size);
      assert.equal(
        firstAuthor,
        await avatarMarkup(names.first().locator(".avatarArt")),
      );
      assert.deepEqual(await totals(), ["1개", "1명", "16명"]);
      assert.ok((await names.first().innerText()).includes("김민재"));
      const changes: string[] = [];
      report.on("request", (r) => {
        if (r.url().includes("/api/")) changes.push(r.url());
      });
      await scope.selectOption("2");
      assert.deepEqual(await totals(), ["1개", "1명", "16명"]);
      assert.ok((await names.first().innerText()).includes("강도윤"));
      await group("동행부").click();
      assert.equal((await totals())[0], "1개");
      await scope.selectOption("1");
      assert.equal((await totals())[0], "0개");
      await group("화평부").click();
      assert.deepEqual(await totals(), ["0개", "0명", "0명"]);
      await report.getByText("소속 회원이 없습니다.").waitFor();
      await group("전체 인원").click();
      await scope.selectOption("year");
      assert.deepEqual(await totals(), ["2개", "2명", "15명"]);
      await scope.selectOption("all");
      assert.deepEqual(await totals(), ["2개", "2명", "15명"]);
      const search = report.getByLabel("회원 이름 검색");
      await search.fill("강도윤");
      assert.equal(await names.count(), 1);
      await search.fill("");
      await search.blur();
      assert.deepEqual(changes, []);
      for (const width of [320, 390, 768, 1280]) {
        await report.setViewportSize({ width, height: 1100 });
        assert.ok(
          await report.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (
          process.env.NEXT_PUBLIC_PREVIEW_SHOTS &&
          (width === 390 || width === 1280)
        ) {
          await report.evaluate(() => {
            window.scrollTo(0, 0);
            return document.fonts.ready;
          });
          await report.screenshot({
            path: ".local/comment-stats-" + width + ".png",
          });
        }
      }
      await scope.selectOption("year");
      await report.getByLabel("연도", { exact: true }).selectOption("2027");
      await report
        .getByRole("heading", { name: "전체 인원 · 2027년 전체" })
        .waitFor();
      assert.deepEqual(await totals(), ["0개", "0명", "17명"]);
      await scope.selectOption("all");
      assert.deepEqual(await totals(), ["2개", "2명", "15명"]);
      console.log(
        "일반 회원 집계 차단, 임원 타 부서 집계 열람, 관리자 연도·기간·부서·회원 필터와 추가 요청 0회 확인",
      );
    } finally {
      await report.close();
    }
    calls.length = 0;
    await comment.fill("작성 중인 다음 댓글");
    await button("다음 미션").click();
    await heading("출애굽기 3–5장");
    assert.equal(await comment.inputValue(), "");
    assert.equal(await p.locator(".missionComment").count(), 1);
    assert.equal(
      await p.locator(".missionComment p").textContent(),
      "다른 달의 묵상",
    );
    await button("이전 미션").click();
    await heading("창세기 49–50장, 출애굽기 1–2장");
    assert.equal(await comment.inputValue(), "작성 중인 다음 댓글");
    await comment.fill("");
    assert.deepEqual(calls, ["/api/mission", "/api/mission"]);
    const beforeDelete = (await state()).wallet.comments;
    await p.locator(".missionComment .link").click();
    await p
      .locator("dialog")
      .getByRole("button", { name: "삭제", exact: true })
      .click();
    await p.getByText("아직 묵상 댓글이 없습니다.").waitFor();
    assert.equal((await state()).wallet.comments, beforeDelete - 1);

    const expired = previous + "-01-31";
    await p.goto(origin + "/mission?day=" + expired);
    await p.getByText(/미션 날짜가 지나 댓글 등록이 마감/).waitFor();
    assert.equal(await comment.count(), 0);
    assert.equal(await button("댓글 등록").count(), 0);
    const old = await (
      await p.request.get(origin + "/api/mission?day=" + expired)
    ).json();
    const blocked = await p.request.post(origin + "/api/change", {
      headers: { Origin: origin },
      data: {
        requestId: crypto.randomUUID(),
        command: {
          type: "addComment",
          day: expired,
          version: old.plan.version,
          body: "지난 날짜 등록 시도",
        },
      },
    });
    assert.equal(blocked.status(), 409);
    assert.match((await blocked.json()).error, /미션 날짜/);
    assert.deepEqual((await state()).wallet, old.wallet);
    calls.length = 0;
    await p.locator(".missionCheck summary").click();
    await button("이날 분량 선택").click();
    await button("다음 미션").click();
    await heading("출애굽기 3–5장");
    await button("이전 미션").click();
    await heading("창세기 49–50장, 출애굽기 1–2장");
    await button("다음 미션").click();
    await p
      .locator(".daily")
      .getByRole("button", { name: "출애굽기 3장", exact: true })
      .click();
    await button("출애굽기 3장 +1회").click();
    await button("출애굽기 3장 +2회").waitFor();
    await button("출애굽기 3장 계획에서 1회 차감").click();
    await button("출애굽기 3장 +1회").waitFor();
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/youth-reading.png" });
    assert.deepEqual(calls, ["/api/mission", "/api/mission", "/api/mission"]);
    calls.length = 0;
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    assert.deepEqual(calls, ["/api/change"]);
    await p.reload();
    await heading("출애굽기 3–5장");
    await button("이전 미션").click();
    await p.getByText(/미션 날짜가 지나 댓글 등록이 마감/).waitFor();
    assert.equal(await comment.count(), 0);
    await p.getByText(/4장 완료 · 0장 남음/).waitFor();
    const january = await (
      await p.request.get(origin + "/api/state?year=" + previous + "&month=1")
    ).json();
    assert.equal(january.monthly, 4);
    assert.equal(january.ownerStats.count, 5);
    assert.ok(
      january.entries.every(
        (e: { reflection: string | null }) => e.reflection === null,
      ),
    );
    assert.equal(
      (
        await (
          await p.request.get(
            origin + "/api/state?year=" + previous + "&month=2",
          )
        ).json()
      ).monthly,
      1,
    );
    console.log(
      "읽기 전 공개 댓글 작성, 날짜별 분리, 삭제 포인트 회수, 지난 미션 댓글 차단, 월 경계 5장 일괄 저장 확인",
    );
    const account = await browser.newContext();
    try {
      const post = (action: string, data: object) =>
        account.request.post(origin + "/api/" + action, {
          headers: { Origin: origin },
          data,
        });
      const temp = await post("login", {
        name: "새회원",
        password: "newuser123",
      });
      assert.deepEqual(await temp.json(), { mustChange: true });
      assert.equal(
        (await account.request.get(origin + "/api/state")).status(),
        428,
      );
      assert.equal(
        (
          await post("password", { old: "newuser123", next: "newpassword123" })
        ).status(),
        200,
      );
      assert.equal(
        (await account.request.get(origin + "/api/state")).status(),
        401,
      );
      assert.equal(
        (
          await post("login", { name: "새회원", password: "newuser123" })
        ).status(),
        401,
      );
      const signedIn = await post("login", {
        name: "새회원",
        password: "newpassword123",
      });
      assert.deepEqual(await signedIn.json(), { mustChange: false });
      assert.equal(
        (await account.request.get(origin + "/api/state")).status(),
        200,
      );
      const current = await (
        await account.request.get(origin + "/api/state")
      ).json();
      const viewer = await account.newPage();
      viewer.setDefaultTimeout(7000);
      viewer.on("pageerror", (e) => errors.push(e.message));
      const press = (name: string) =>
        viewer.getByRole("button", { name, exact: true }).click();
      await viewer.goto(origin + "/reading");
      for (let n = 1; n <= 4; n++) await press("창세기 " + n + "장 0회");
      await press("한 번에 저장");
      await viewer.locator(".selectionBar").waitFor({ state: "detached" });
      await viewer.goto(origin + "/avatar");
      await press("배경");
      await viewer.locator(".avTile").filter({ hasText: "백합 정원" }).click();
      await press("구매하고 저장 · 4P");
      await press("4P 사용하고 저장");
      await viewer.getByRole("button", { name: "포인트 내역 0P" }).waitFor();
      const walletState = async () =>
        (await (await account.request.get(origin + "/api/state")).json())
          .wallet;
      assert.equal((await walletState()).look.background, 8);
      await press("내 읽기표");
      await press("창세기 1장 1회 차감");
      await press("한 번에 저장");
      await viewer
        .locator("dialog")
        .getByText(/무작위로 회수/)
        .waitFor();
      assert.deepEqual((await walletState()).owned, ["garden"]);
      await press("저장");
      await viewer.getByText(/백합 정원 회수 .* 구매액 4P 복원/).waitFor();
      const cleared = await walletState();
      assert.deepEqual(cleared.owned, []);
      assert.equal(cleared.spent, 0);
      assert.equal(cleared.chapters, 3);
      assert.equal(cleared.look.background, 0);
      await press("창세기 5장 0회");
      await press("창세기 6장 0회");
      await press("한 번에 저장");
      await viewer.locator(".selectionBar").waitFor({ state: "detached" });
      await viewer.goto(origin + "/avatar");
      await press("랜덤 5P");
      await press("5P 사용하고 돌리기");
      await viewer.getByRole("button", { name: "포인트 내역 0P" }).waitFor();
      const rolled = await walletState();
      assert.equal(rolled.randomSpent, 5);
      assert.deepEqual(rolled.look, cleared.look);
      assert.ok(
        await viewer.getByRole("button", { name: "랜덤 5P" }).isDisabled(),
      );
      await press("원래대로");
      await viewer.reload();
      await press("포인트 내역 0P");
      await viewer
        .locator("dialog")
        .getByText("-5P", { exact: true })
        .waitFor();
      assert.equal((await walletState()).randomSpent, 5);
      console.log(
        "랜덤 확인 취소 0P · 실행 5P · 원래대로와 새로고침 후에도 사용료 유지 확인",
      );
      console.log(
        "유료 배경 착용 → 차감 전 경고 → 회수 및 4P 복원 → 기본 배경 확인",
      );
      const full = await post("change", {
        requestId: crypto.randomUUID(),
        command: {
          type: "readingBatch",
          member: current.me.id,
          year: current.year,
          sheets: [
            {
              id: current.sheets[0].id,
              changes: [],
              additions: books.map((b) => ({
                date: today(),
                book: b.id,
                chapters: Array.from({ length: b.size }, (_, i) => i + 1),
              })),
            },
          ],
        },
      });
      assert.equal(full.status(), 200);
      assert.equal((await full.json()).added, 1189);
      console.log("66권의 1,189장을 하나의 API 요청으로 저장 확인");
      await viewer.setViewportSize({ width: 390, height: 840 });
      await viewer.goto(origin + "/avatar");
      const chooseNew = (name: string) =>
        viewer
          .locator(".avTile, .avFaces button")
          .filter({ hasText: name })
          .click();
      await chooseNew("딸기 베레모");
      await press("소품");
      await chooseNew("들꽃 다발");
      await press("배경");
      await chooseNew("벚꽃길");
      await press("얼굴");
      await chooseNew("양쪽 올림");
      await chooseNew("사랑");
      await press("구매하고 저장 · 19P");
      assert.equal((await walletState()).spent, 0);
      await press("19P 사용하고 저장");
      await viewer
        .getByRole("button", { name: "포인트 내역 1,170P" })
        .waitFor();
      await viewer.reload();
      await press("내 옷장");
      for (const name of [
        "양쪽 올림",
        "사랑",
        "딸기 베레모",
        "들꽃 다발",
        "벚꽃길",
      ]) {
        const choice = viewer
          .locator(".avTile, .avFaces button")
          .filter({ hasText: name });
        await choice.getByText("보유").waitFor();
        assert.equal(await choice.getAttribute("aria-pressed"), "true");
      }
      assert.equal(
        await viewer
          .locator(".avFaces button")
          .filter({ hasText: "신남" })
          .count(),
        0,
      );
      await viewer.close();
      console.log(
        "신규 의상·소품·배경·머리·표정 5개 일괄 결제, 보유 목록과 재착용 확인",
      );
    } finally {
      await account.close();
    }
    console.log(
      "임시 비밀번호 변경 강제, 이전 세션 만료, 새 비밀번호 로그인 확인",
    );
    assert.deepEqual(errors, []);
    console.log("로그아웃 → 관리자 로그인 → 회원 등록 → 부서 추가 확인");
  } finally {
    await browser.close();
  }
} finally {
  if (server.exitCode === null) {
    const ended = once(server, "exit");
    server.kill("SIGTERM");
    await ended;
  }
}
