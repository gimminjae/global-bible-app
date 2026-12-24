import test from "node:test";
import assert from "node:assert/strict";
import type { Dashboard } from "../src/domain/common";
import { ScreenCache, screenRequest } from "../src/components/screen-cache";

const example = (actor: string, year = 2026) =>
  ({ me: { id: actor }, year }) as Dashboard;
test("화면 캐시는 본인·대리 입력, 연도, 읽기표 및 이력 페이지를 구분한다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const cache = new ScreenCache();
  const v = { path: "/reading", year: 2026, sheet: "book" };
  const d = example("a");
  cache.remember(v, d);
  assert.equal(cache.get({ ...v, member: "a", book: 2 }), d);
  for (const diff of [
    { member: "b" },
    { year: 2025 },
    { page: 1 },
    { sheet: "other" },
    { book: 1, chapter: 2 },
    { logPage: 1 },
  ])
    assert.equal(cache.get({ ...v, ...diff }), undefined);
  t.mock.timers.tick(29999);
  assert.equal(cache.get(v), d);
  t.mock.timers.tick(1);
  assert.equal(cache.get(v), undefined);
  cache.remember(v, d);
  cache.remember({ path: "/" }, example("b"));
  assert.equal(cache.get(v), undefined);
  cache.clear();
  assert.equal(cache.get({ path: "/" }), undefined);
});
test("화면별 조회 키에 임시 표 ID를 포함하지 않으며 저장 후 이전 순위와 기록을 무효화한다", () => {
  const cache = new ScreenCache(),
    d = example("a");
  const v = { path: "/reading", member: "b", draft: "new" };
  const rank = { path: "/rankings" };
  cache.remember(v, d);
  cache.remember(rank, d);
  assert.equal(screenRequest(v, d), "reading?year=2026&member=b");
  assert.equal(cache.get({ ...v, draft: "temp" }), undefined);
  assert.equal(cache.get({ ...rank, month: 5 }), undefined);
  assert.equal(cache.get({ ...rank, all: "teams" }), d);
  cache.invalidate();
  assert.equal(cache.get(v), undefined);
  assert.equal(cache.get(rank), undefined);
});
