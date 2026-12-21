import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

const origin = "http://127.0.0.1:3211";
const server = spawn(
  process.execPath,
  ["--import", "tsx", "scripts/local.ts", "--test"],
  { stdio: "inherit" },
);
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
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
    await p.goto(origin);
    await p.locator("[name=name]").fill("강도윤");
    await p.locator("[name=password]").fill("reading1234");
    await button("로그인").click();
    await heading("강도윤님, 반가워요!");
    await fits();
    assert.equal(await button("관리").count(), 0);
    await button("내 읽기표").click();
    await button("읽기표 추가").click();
    await p.locator("dialog input[name=name]").fill("저녁 묵상");
    await button("만들기").click();
    await heading("저녁 묵상");
    const draft = p.locator(".chapterPanel textarea[name=reflection]");
    const field = p.locator("dialog textarea[name=reflection]");
    const rangeNote = "오늘도 창조의 선물을 기억하기";
    const note = "빛이 있으라\n오늘은 감사한 일을 하나씩 적어 보자.";
    const revised = "빛이 있으라\n감사한 일을 한 가지씩 나누기";
    await draft.fill(rangeNote);
    await fits();
    await button("여러 장 기록").click();
    await p.locator("input[name=to]").fill("3");
    assert.equal(await field.inputValue(), rangeNote);
    await fits();
    if (process.env.PREVIEW_SHOTS)
      await p.screenshot({ path: ".local/reflection-range.png" });
    await button("저장").click();
    await button("창세기 3장 1회, 읽기 추가").waitFor();
    assert.equal(await draft.inputValue(), "");
    assert.equal(await p.getByText(rangeNote, { exact: true }).count(), 3);
    await draft.fill(note);
    if (process.env.PREVIEW_SHOTS) {
      await p.locator(".toast").waitFor({ state: "hidden" });
      await draft.evaluate((el) => el.closest("section")?.scrollIntoView());
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local/reflection-input.png" });
    }
    await button("창세기 1장 1회, 읽기 추가").click();
    await button("창세기 1장 2회, 읽기 추가").waitFor();
    assert.equal(await draft.inputValue(), "");
    await p.reload();
    await p.getByText(note, { exact: true }).waitFor();
    await button("창세기 1장 2회, 읽기 추가").click();
    await button("창세기 1장 3회, 읽기 추가").waitFor();
    await button("창세기 1장 기록 확인 및 취소").click();
    await button("기록 수정").first().click();
    assert.equal(await field.inputValue(), "");
    await field.fill("뒤늦게 남긴 묵상");
    await button("수정하기").click();
    await p.getByText("뒤늦게 남긴 묵상", { exact: true }).waitFor();
    await button("취소").first().click();
    await p.getByText(/묵상이 있다면 함께 삭제됩니다/).waitFor();
    await button("기록 취소").click();
    await p.locator("dialog").waitFor({ state: "detached" });
    const row = p.locator("article").filter({ hasText: "빛이 있으라" });
    assert.equal(await row.locator(".reflection span").textContent(), note);
    await row.getByRole("button", { name: "기록 수정" }).click();
    assert.equal(await field.inputValue(), note);
    await field.fill(revised);
    await button("수정하기").click();
    await p.locator("dialog").waitFor({ state: "detached" });
    assert.equal(await row.locator(".reflection span").textContent(), revised);
    await fits();
    if (process.env.PREVIEW_SHOTS) {
      await p.reload();
      await row.waitFor();
      await p.screenshot({ path: ".local/reflection-history.png" });
    }
    const state = async () =>
      await (await p.request.get(origin + "/api/state")).json();
    const d = await state();
    assert.equal(d.ownerStats.count, 3);
    assert.equal(d.ownerStats.total, 4);
    assert.equal(d.sheets.length, 2);
    assert.equal(d.members.length, 0);
    assert.ok(!JSON.stringify(d).includes("뒤늦게 남긴 묵상"));
    assert.equal(
      d.entries.filter(
        (e: { reflection: string | null }) => e.reflection === rangeNote,
      ).length,
      3,
    );
    console.log(
      "회원 로그인 → 읽기표 생성 → 여러 장 묵상 → 반복 → 새로고침 → 기록 취소 · 묵상 수정 확인",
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
      .fill("한 가지씩");
    assert.equal(
      await p.locator(".log .reflection span").textContent(),
      revised,
    );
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
    await p.getByText("읽기표 열기", { exact: true }).first().click();
    await heading("장별 읽기표");
    assert.equal(await draft.count(), 0);
    await button("창세기 5장 0회, 읽기 추가").click();
    await p.locator("dialog [name=reason]").fill("읽기표 대리 기록 확인");
    await button("저장").click();
    await button("창세기 5장 1회, 읽기 추가").waitFor();
    await button("읽기표 목록").click();
    await p.getByText("강도윤님의 변경 이력 보기").click();
    await p.getByText(/사유.*읽기표 대리 기록 확인/).waitFor();
    await button("내 정보").click();
    await button("로그아웃").click();
    console.log("임원 로그인 → 부서 회원 대리 수정 → 사유 이력 확인");
    await button("예시 데이터로 둘러보기").click();
    await p.setViewportSize({ width: 1280, height: 800 });
    await button("관리").click();
    await heading("청년회 관리");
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
