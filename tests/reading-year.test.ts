import test from "node:test";
import assert from "node:assert/strict";
import { currentYear } from "../src/domain/common";
import { entryView, followsCalendar } from "../src/components/reading-year";

test("한국 시간 1월 1일 자정부터 이전 홈 주소의 연도와 월을 초기화한다", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-31T14:59:59.999Z"),
  });
  const previous = { path: "/", year: 2026, month: 12 };
  assert.equal(currentYear(), 2026);
  assert.equal(entryView(previous), previous);
  t.mock.timers.tick(1);
  assert.equal(currentYear(), 2027);
  assert.deepEqual(entryView(previous), { path: "/" });
  assert.deepEqual(entryView({ path: "/reading", year: 2026 }), {
    path: "/reading",
  });
  assert.deepEqual(entryView({ path: "/", year: 2027, month: 2 }), {
    path: "/",
    year: 2027,
    month: 2,
  });
});

test("연도가 바뀌어도 특정 읽기표, 미션, 계획 및 이력 링크의 연도는 그대로 둔다", () => {
  for (const view of [
    { path: "/reading", year: 2026, sheet: "saved" },
    { path: "/reading", year: 2026, draft: "pending" },
    { path: "/reading", year: 2026, member: "member" },
    { path: "/mission", year: 2026, day: "2026-12-31" },
    { path: "/plans", year: 2026, month: 12 },
    { path: "/comment-stats", year: 2026, month: 12 },
  ]) {
    assert.equal(followsCalendar(view), false);
    assert.equal(entryView(view, 2027), view);
  }
});
