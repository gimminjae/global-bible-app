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
    assert.equal(await p.title(), "성경읽기 | 구리교회 교회학교 중고등부");
    await p.locator(".scenery .brand").getByText("교회학교 중고등부").waitFor();
    await p.getByText("비밀번호를 잊으셨나요?").click();
    await p.getByText(/중고등부 관리자/).waitFor();
    await p.getByText("비밀번호를 잊으셨나요?").click();
    await p.locator("[name=name]").fill("강도윤");
    await p.locator("[name=password]").fill("reading1234");
    await button("로그인").click();
    await heading("강도윤님, 반가워요!");
    await p.locator("header .brand").getByText("교회학교 중고등부").waitFor();
    await p.locator("footer").getByText("구리교회 교회학교 중고등부").waitFor();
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
      await heading("읽기 순위");
      await p
        .getByRole("option", { name: "교회학교 중고등부 전체" })
        .waitFor({ state: "attached" });
      await button("부서").click();
      await heading("부서 현황");
      await button("내 읽기표").click();
      await button("읽기표 추가").waitFor();
      await button("홈").click();
      await heading("강도윤님, 반가워요!");
    }
    assert.deepEqual(calls, [
      "/api/rankings",
      "/api/departments",
      "/api/reading",
    ]);
    console.log(
      "메뉴 이동 20회, 최초 화면별 조회 3회, 재방문 조회 0회 및 대기 화면 확인",
    );
    calls.length = 0;
    await button("내 읽기표").click();
    await button("읽기표 추가").waitFor();
    await p.locator("#nl-badge-frame").evaluate((el) => el.remove());
    await button("읽기표 추가").click();
    await p.locator("dialog input[name=name]").fill("저녁 묵상");
    await button("읽기표 추가하기").click();
    await heading("저녁 묵상");
    const draft = p.locator(".chapterPanel textarea[name=reflection]");
    const field = p.locator("dialog textarea[name=reflection]");
    const rangeNote = "오늘도 창조의 선물을 기억하기";
    const gospelNote = "마태복음에서 마음에 남은 말씀";
    const note = "빛이 있으라\n오늘은 감사한 일을 하나씩 적어 보자.";
    const saveReading = button("한 번에 저장");
    assert.equal(
      (await (await p.request.get(origin + "/api/state")).json()).sheets.length,
      1,
    );
    await draft.fill("초안");
    await button("창세기 1장 0회").click();
    await button("창세기 4장 0회").click();
    await button("창세기 4장 1회 차감").click();
    await draft.fill(rangeNote);
    await fits();
    await button("범위 선택").click();
    await p.locator("input[name=to]").fill("3");
    assert.equal(await field.inputValue(), rangeNote);
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/reflection-range.png" });
    await button("선택에 추가").click();
    assert.equal(
      await p.locator(".chapter button[data-pending=true]").count(),
      3,
    );
    await p.getByLabel("성경 바로 선택").selectOption("40");
    await button("마태복음 1장 0회").click();
    await button("마태복음 5장 0회").click();
    await draft.fill(gospelNote);
    const firstDay = today().slice(0, 4) + "-01-01";
    await p.locator(".inlineDate input").fill(firstDay);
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
      await draft.evaluate((el) => el.closest(".book")?.scrollIntoView());
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local/reading-batch.png" });
    }
    await p.locator(".selectionList button").first().click();
    await button("창세기 1장 1회").waitFor();
    assert.equal(await draft.inputValue(), rangeNote);
    p.once("dialog", (dialog) => void dialog.dismiss());
    await button("순위").click();
    await heading("저녁 묵상");
    assert.deepEqual(calls, []);
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    await p.getByText("창세기 1–3장", { exact: true }).waitFor();
    assert.deepEqual(calls, ["/api/change"]);
    assert.equal(await draft.inputValue(), "");
    assert.equal(await p.getByText(rangeNote, { exact: true }).count(), 1);
    assert.equal(await p.getByText(gospelNote, { exact: true }).count(), 2);
    assert.equal(
      await p.locator("article small").filter({ hasText: firstDay }).count(),
      3,
    );
    console.log(
      "번호 추가 · 차감 · 범위와 두 권 묵상 편집 중 요청 0회, 5장 저장 1회 · 추가 조회 0회 확인",
    );
    await p.locator(".inlineDate input").fill(today());
    await button("창세기 4장 0회").click();
    await button("초기화").click();
    assert.equal(
      await button("창세기 4장 0회").getAttribute("data-pending"),
      "false",
    );
    await draft.fill("초안");
    assert.ok(await saveReading.isDisabled());
    await draft.fill(note);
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
      await draft.evaluate((el) => el.closest("section")?.scrollIntoView());
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local/reflection-input.png" });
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
    assert.equal(await draft.inputValue(), note);
    assert.equal(
      await button("창세기 1장 3회").getAttribute("data-pending"),
      "true",
    );
    await saveReading.click();
    await p.locator(".selectionBar").waitFor({ state: "detached" });
    await button("창세기 1장 3회").waitFor();
    assert.equal(await draft.inputValue(), "");
    await p.reload();
    await p.getByText(note, { exact: true }).waitFor();
    await p.getByText("창세기 1장 · 2회", { exact: true }).waitFor();
    console.log(
      "같은 장 3회 추가 후 1회 차감, 응답 유실 재시도와 새로고침 뒤에도 2회만 추가",
    );
    await button("창세기 1장 3회").waitFor();
    calls.length = 0;
    assert.equal(await button("기록 수정").count(), 0);
    assert.equal(await button("취소").count(), 0);
    const row = p.locator("article").filter({ hasText: "빛이 있으라" });
    assert.equal(await row.locator(".reflection span").textContent(), note);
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
    await draft.fill("다른 표 묵상");
    await button("읽기표 목록").click();
    await heading("내 읽기표");
    await p
      .locator(".reviewSelection")
      .getByText("3회 차감", { exact: true })
      .waitFor();
    assert.equal(calls.filter((v) => v === "/api/change").length, 0);
    const pending = await (await p.request.get(origin + "/api/state")).json();
    assert.equal(pending.ownerStats.total, 7);
    assert.ok(!JSON.stringify(pending).includes("다른 표 묵상"));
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
    await p.getByText("다른 표 묵상", { exact: true }).waitFor();
    await row.getByText("수정한 저녁 묵상", { exact: false }).waitFor();
    console.log(
      "여러 읽기표 · 장별 추가, 차감, 이름 변경 후 최종 저장 1회 확인",
    );
    await fits();
    if (process.env.NEXT_PUBLIC_PREVIEW_SHOTS) {
      await p.reload();
      await row.waitFor();
      await p.screenshot({ path: ".local/reflection-history.png" });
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
    assert.equal(await row.locator(".reflection span").textContent(), note);
    assert.equal(
      d.entries.filter(
        (e: { reflection: string | null }) => e.reflection === rangeNote,
      ).length,
      1,
    );
    console.log(
      "회원 로그인 → 읽기표 생성 → 여러 장 묵상 → 반복 → 새로고침 → 횟수 차감 · 묵상 보존 확인",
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
    await button("홈").click();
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
    await button("부서 순위").click();
    await fits();
    await button("내 정보").click();
    await p
      .getByRole("searchbox", { name: "변경 이력 검색" })
      .fill("감사한 일을");
    assert.equal(await p.locator(".log .reflection span").textContent(), note);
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
    await p
      .getByRole("button", { name: /소망부/ })
      .first()
      .click();
    await button("강도윤").click();
    await heading("강도윤님의 읽기표");
    assert.equal(await p.locator(".reflection").count(), 0);
    await oldSheet.getByText("읽기표 열기").click();
    await heading("장별 읽기표");
    assert.equal(await draft.count(), 0);
    calls.length = 0;
    await button("창세기 9장 1회 차감").click();
    await button("창세기 9장 0회").waitFor();
    await button("창세기 5장 0회").click();
    await button("창세기 5장 1회").click();
    await button("창세기 7장 0회").click();
    assert.equal(await p.locator("dialog").count(), 0);
    await saveReading.click();
    assert.deepEqual(calls, []);
    await p.locator("dialog [name=reason]").fill("읽기표 대리 기록 확인");
    await button("저장").click();
    await button("창세기 9장 0회").waitFor();
    await button("창세기 5장 2회").waitFor();
    await button("창세기 7장 1회").waitFor();
    assert.deepEqual(calls, ["/api/change"]);
    await button("읽기표 목록").click();
    await p.getByText("강도윤님의 변경 이력 보기").click();
    await p
      .getByText(/사유.*읽기표 대리 기록 확인/)
      .first()
      .waitFor();
    await button("내 정보").click();
    await button("로그아웃").click();
    console.log("임원 로그인 → 부서 회원 대리 수정 → 사유 이력 확인");
    await button("예시 데이터로 둘러보기").click();
    await p.setViewportSize({ width: 1280, height: 800 });
    await button("관리").click();
    await heading("교회학교 중고등부 관리");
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
                reflection: b.name.padEnd(2000, "가"),
              })),
            },
          ],
        },
      });
      assert.equal(full.status(), 200);
      assert.equal((await full.json()).added, 1189);
      console.log(
        "66권의 2,000자 묵상과 1,189장을 하나의 API 요청으로 저장 확인",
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
