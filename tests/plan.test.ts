import test from "node:test";
import assert from "node:assert/strict";
import schedule from "../src/domain/2027.json";
import { books } from "../src/domain/common";
import { chaptersOf, validDay, passageText } from "../src/domain/plan";
import { input } from "../src/server/commands";
import { supabaseConfig } from "../src/server/supabase";
import { connection } from "../src/server/db";
import { randomUUID } from "node:crypto";
test("첨부한 2027년 읽기표의 330일, 66권, 1189장과 월별 요약을 대조한다", () => {
  const entries = Object.entries(schedule);
  assert.equal(entries.length, 330);
  const totals = Array(11).fill(0);
  const actual = entries.flatMap(([date, ranges], i) => {
    assert.equal(
      date,
      new Date(Date.UTC(2027, 0, 2 + i)).toISOString().slice(0, 10),
    );
    assert.ok(validDay(ranges));
    const ch = chaptersOf(ranges);
    assert.ok(ch.length === 3 || ch.length === 4);
    totals[Number(date.slice(5, 7)) - 1] += ch.length;
    return ch.map((c) => c.key);
  });
  assert.deepEqual(
    totals,
    [108, 100, 112, 108, 112, 108, 112, 111, 109, 111, 98],
  );
  assert.equal(actual.length, 1189);
  assert.deepEqual(
    actual,
    books.flatMap((b) =>
      Array.from({ length: b.size }, (_, i) => b.id + "-" + (i + 1)),
    ),
  );
  assert.equal(passageText(schedule["2027-01-02"]), "창세기 1–3장");
  assert.equal(passageText(schedule["2027-11-27"]), "요한계시록 19–22장");
});
test("계획에서 유효하지 않은 날짜, 권·장과 겹치는 범위를 거절한다", () => {
  const valid = { book: 1, start: 2, end: 3 };
  const accepts = (date: string, ranges: unknown[]) =>
    input.safeParse({
      requestId: randomUUID(),
      command: {
        type: "plan",
        year: 2027,
        department: null,
        version: null,
        title: "계획",
        days: { [date]: ranges },
      },
    }).success;
  assert.equal(accepts("2027-02-29", [valid]), false);
  for (const bad of [{ book: 67 }, { start: 0 }, { end: 1 }, { end: 51 }])
    assert.equal(accepts("2027-01-01", [{ ...valid, ...bad }]), false);
  assert.equal(
    accepts("2027-03-01", [valid, { ...valid, start: 3, end: 4 }]),
    false,
  );
  assert.ok(accepts("2027-03-01", [valid, { ...valid, book: 2 }]));
});
test("청년회 앱은 중고등부 Supabase 접속 설정을 거부한다", () => {
  const ref = "awysztahpkbztccmdqun";
  assert.throws(
    () =>
      supabaseConfig({
        NODE_ENV: "test",
        NEXT_PUBLIC_SUPABASE_URL: "https://" + ref + ".supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_dummy",
      }),
    /중고등부/,
  );
  assert.throws(
    () =>
      connection(
        "postgresql://postgres." +
          ref +
          "@example.pooler.supabase.com/postgres",
      ),
    /중고등부/,
  );
});
