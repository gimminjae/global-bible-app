import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { Client } from "pg";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { provision } from "../scripts/provision";
import { transaction, HttpError } from "../src/server/db";
import { login, authenticate, changePassword } from "../src/server/auth";
import { mutate, input } from "../src/server/commands";
import { dashboard, type Screen } from "../src/server/dashboard";
import { execute } from "../src/server/actions";
import { books, today, currentYear } from "../src/domain/common";

test("실제 PostgreSQL에서 읽기표, 순위, 권한과 연도 마감을 검증한다", async (t) => {
  const pw = randomBytes(24).toString("hex"),
    port = 54382;
  const cluster = new EmbeddedPostgres({
    databaseDir: join(mkdtempSync(join(tmpdir(), "guri-test-")), "db"),
    user: "postgres",
    password: pw,
    port,
    persistent: false,
    postgresFlags: ["-h", "127.0.0.1"],
    authMethod: "scram-sha-256",
    onLog: () => {},
    autoRehydrateSymlinks: true,
  });
  await cluster.initialise();
  await cluster.start();
  t.after(async () => {
    await (
      globalThis as typeof globalThis & {
        youthPool?: { end: () => Promise<void> };
      }
    ).youthPool?.end();
    await cluster.stop();
  });
  const url = (role: string) =>
    "postgresql://" + role + ":" + pw + "@127.0.0.1:" + port + "/postgres";
  process.env.NEXT_PUBLIC_DATABASE_URL = url("youth_app");
  await provision(url("postgres"), "관리자", "reading1234", pw);
  const sign = async (name: string, password = "reading1234") => {
    const result = await transaction((db) => login(db, name, password, null));
    assert.ok(result.token);
    return result.token;
  };
  const admin = await sign("관리자"),
    editor = await sign("이은혜"),
    plain = await sign("강도윤"),
    other = await sign("박지훈");
  const get = (token: string, q = "") =>
    transaction(
      async (db) =>
        dashboard(db, await authenticate(db, token), new URLSearchParams(q)),
      true,
    );
  const change = (
    token: string,
    command: object,
    reason?: string,
    requestId = randomUUID(),
  ) =>
    transaction(async (db) =>
      mutate(
        db,
        await authenticate(db, token),
        input.parse({ command, requestId, reason }),
      ),
    ) as Promise<{ id: string }>;
  const denies = (status: number) => (e: unknown) =>
    e instanceof HttpError && e.status === status;
  const before = await get(plain);
  const member = before.me.id,
    year = currentYear();
  const my = (d: typeof before) => d.ownerStats;
  const dept = (d: typeof before) =>
    d.teams.find((a) => a.id === d.me.department_id)!;
  const first = before.sheets[0].id;
  const add = { type: "sheet", member, year, name: "두 번째" };
  const second = (await change(plain, add)).id;
  const read = {
    type: "read",
    sheet: first,
    book: 1,
    chapters: [1, 2],
    date: today(),
  };
  await t.test(
    "미기록 인원, 개인 범위, 타 부서 임원, 대리 수정 사유",
    async () => {
      assert.equal(my(before).count, 0);
      assert.equal(before.teams.length, 3);
      assert.deepEqual(before.roster, []);
      assert.ok(!("standings" in before));
      assert.deepEqual(before.members, []);
      await assert.rejects(get(other, "member=" + member), denies(403));
      await assert.rejects(change(other, read, "정정"), denies(403));
      await assert.rejects(change(editor, read), denies(403));
      await assert.rejects(
        change(plain, { type: "year", year, closed: true }),
        denies(403),
      );
      assert.equal((await get(plain)).sheets.length, 2);
      await assert.rejects(change(editor, read, "대리 등록"), denies(403));
      await change(admin, read, "대리 등록");
      assert.equal((await get(plain)).logs[0].reason, "대리 등록");
    },
  );
  await t.test("중복 요청과 범위 검증, 교차 읽기표 합산, 보관", async () => {
    const key = randomUUID();
    const extra = { ...read, sheet: second, chapters: [1, 3] };
    await Promise.all([
      change(plain, extra, undefined, key),
      change(plain, extra, undefined, key),
    ]);
    await assert.rejects(change(plain, read, undefined, key), denies(409));
    await assert.rejects(
      change(plain, { ...read, chapters: [4, 51] }),
      denies(400),
    );
    const after = await get(plain);
    assert.equal(my(after).count, 3);
    assert.equal(my(after).total, 4);
    assert.equal(after.monthly, 4);
    assert.equal(dept(after).total, dept(before).total + 4);
    const edit = {
      type: "editSheet",
      sheet: second,
      archived: true,
      name: "보관",
    };
    await change(plain, edit);
    await assert.rejects(change(plain, extra), denies(409));
    assert.equal(my(await get(plain)).total, 4);
    await change(plain, { ...edit, archived: false });
  });
  const minus = (
    sheet: string,
    book: number,
    chapter: number,
    expected = 1,
    count = 1,
    y = year,
  ) => ({
    type: "readingBatch",
    member,
    year: y,
    sheets: [
      {
        id: sheet,
        additions: [],
        decrements: [{ book, chapter, expected, count }],
      },
    ],
  });
  await t.test(
    "연속 범위는 물리적으로 한 행, 건너뛴 장은 분리, 이전 수정·취소 명령 거절",
    async () => {
      const current = await get(plain, "sheet=" + first + "&book=1&chapter=2");
      assert.deepEqual(
        current.entries.map((e) => [e.chapter, e.end_chapter]),
        [[1, 2]],
      );
      assert.equal((await get(plain, "sheet=" + second)).entries.length, 2);
      const actual = await transaction(
        (db) =>
          db.all(
            "select chapter,end_chapter from reading_events where sheet_id=$1",
            [first],
          ),
        true,
      );
      assert.deepEqual(actual, [{ chapter: 1, end_chapter: 2 }]);
      for (const type of ["void", "correct"]) {
        const cmd = { type, entry: current.entries[0].id, date: today() };
        assert.equal(
          input.safeParse({ requestId: randomUUID(), command: cmd }).success,
          false,
        );
        assert.equal(
          input.safeParse({
            requestId: randomUUID(),
            command: {
              type: "readingBatch",
              member,
              year,
              sheets: [{ id: first, additions: [], changes: [cmd] }],
            },
          }).success,
          false,
        );
      }
      await assert.rejects(
        transaction((db) =>
          db.all(
            "update reading_events set reflection=null where sheet_id=$1",
            [first],
          ),
        ),
        /permission denied/,
      );
    },
  );
  await t.test("동시 차감, 중복 차감 및 0회 미만 방지", async () => {
    const c = minus(second, 1, 3);
    const outcomes = await Promise.allSettled([
      change(plain, c),
      change(plain, c),
    ]);
    assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(change(plain, c), denies(409));
    await assert.rejects(change(plain, minus(second, 1, 1, 1, 2)), denies(400));
    const part = c.sheets[0];
    await assert.rejects(
      change(plain, {
        ...c,
        sheets: [
          { ...part, decrements: [...part.decrements, ...part.decrements] },
        ],
      }),
      denies(400),
    );
    const after = await get(plain, "sheet=" + second);
    assert.equal(after.counts["1-3"], undefined);
    assert.equal(my(after).count, 2);
    assert.equal(my(after).total, 3);
  });
  await t.test(
    "반복 횟수가 같은 범위를 한 행에 저장하고 차감과 재시도 결과를 검증한다",
    async () => {
      const initial = await get(plain);
      const cmd = (counts: unknown) => ({
        type: "readingBatch",
        member,
        year,
        sheets: [
          {
            id: first,
            additions: [
              {
                book: 2,
                chapters: counts,
                date: today(),
                reflection: "다시 읽기",
              },
            ],
            decrements: [],
          },
        ],
      });
      await assert.rejects(change(plain, cmd({ 41: 2 })), denies(400));
      for (const invalid of [{}, { "01": 2 }, { "1.5": 2 }, { 0: 1 }])
        assert.equal(
          input.safeParse({ requestId: randomUUID(), command: cmd(invalid) })
            .success,
          false,
        );
      for (const n of [-1, 0, 1.5, 1000001]) {
        assert.equal(
          input.safeParse({ requestId: randomUUID(), command: cmd({ 1: n }) })
            .success,
          false,
        );
      }
      const payload = cmd({ 1: 3, 2: 3, 3: 3, 4: 1 });
      const requestId = randomUUID();
      for (let n = 0; n < 2; n++)
        assert.deepEqual(await change(plain, payload, undefined, requestId), {
          added: 10,
          decremented: 0,
          created: 0,
          edited: 0,
        });
      const saved = await get(plain, "sheet=" + first);
      assert.equal(saved.ownerStats.total, initial.ownerStats.total + 10);
      assert.equal(saved.ownerStats.count, initial.ownerStats.count + 4);
      assert.equal(dept(saved).total, dept(initial).total + 10);
      assert.equal(saved.monthly, initial.monthly + 10);
      assert.deepEqual(
        [1, 2, 3, 4].map((n) => saved.counts["2-" + n]),
        [3, 3, 3, 1],
      );
      const rows = saved.entries
        .filter((e) => e.book_id === 2)
        .sort((a, b) => a.chapter - b.chapter);
      assert.deepEqual(
        rows.map((e) => [e.chapter, e.end_chapter, e.delta, e.reflection]),
        [
          [1, 3, 3, "다시 읽기"],
          [4, 4, 1, "다시 읽기"],
        ],
      );
      assert.ok(
        saved.logs.some(
          (l) => l.detail.reads === 3 && l.reflection === "다시 읽기",
        ),
      );
      await change(plain, minus(first, 2, 2, 3, 1));
      const updated = await get(plain, "sheet=" + first);
      assert.equal(updated.counts["2-2"], 2);
      assert.equal(updated.monthly, initial.monthly + 9);
      const clear = minus(first, 2, 1, 3, 3);
      for (const [chapter, amount] of [
        [2, 2],
        [3, 3],
        [4, 1],
      ])
        clear.sheets[0].decrements.push({
          book: 2,
          chapter,
          count: amount,
          expected: amount,
        });
      await change(plain, clear);
      assert.deepEqual((await get(plain)).ownerStats, initial.ownerStats);
      assert.equal(dept(await get(plain)).total, dept(initial).total);
    },
  );
  await t.test("집계에서 제외해도 개인 기록은 유지된다", async () => {
    const eligibility = {
      type: "participation",
      id: member,
      year,
      department: before.me.department_id,
      included: false,
    };
    await change(admin, eligibility, "집계 제외");
    const excluded = await get(plain);
    assert.equal(excluded.ownerIncluded, false);
    assert.equal(excluded.ownerStats.count, 2);
    assert.equal(dept(excluded).total, dept(before).total);
    await change(admin, { ...eligibility, included: true }, "다시 포함");
  });
  await t.test(
    "회차별 묵상과 개인 이력, 차감 시 비공개 및 내용 보존",
    async () => {
      const note = "묵상 첫 줄\n주어진 하루에 감사하기";
      const range = {
        ...read,
        book: 66,
        chapters: [20, 21],
        reflection: "  " + note + "  ",
      };
      const filter = "sheet=" + first + "&book=66&chapter=21";
      const chapter = async () => (await get(plain, filter)).entries;
      const total = my(await get(plain)).total;
      assert.equal(
        input.safeParse({
          command: { ...range, reflection: "가".repeat(2001) },
          requestId: randomUUID(),
        }).success,
        false,
      );
      await assert.rejects(change(editor, range, "대리 기록"), denies(403));
      await change(plain, range);
      const saved = await get(plain);
      assert.equal(
        saved.entries.filter((e) => e.reflection === note).length,
        1,
      );
      assert.equal(saved.logs[0].reflection, note);
      assert.ok(!JSON.stringify(saved.logs[0].detail).includes("묵상 첫 줄"));
      await change(plain, {
        ...range,
        chapters: [21],
        reflection: "두 번째 묵상",
      });
      const [repeat, original] = await chapter();
      assert.equal(repeat.reflection, "두 번째 묵상");
      assert.equal(original.reflection, note);
      for (const token of [editor, admin]) {
        const proxy = await get(
          token,
          "member=" + member + "&" + filter + (token === admin ? "&all=1" : ""),
        );
        assert.equal(proxy.entries.length, 2);
        assert.ok(proxy.entries.every((e) => e.reflection === null));
        assert.ok(!JSON.stringify(proxy).includes("묵상 첫 줄"));
      }
      assert.equal(my(await get(plain)).total, total + 3);
      const cmd = minus(first, 66, 21, 2, 2);
      cmd.sheets[0].decrements.push({
        book: 66,
        chapter: 20,
        expected: 1,
        count: 1,
      });
      await change(plain, cmd);
      const cleared = await get(plain);
      assert.equal(my(cleared).total, total);
      assert.equal(
        cleared.entries.find((e) => e.id === original.id)?.reflection,
        note,
      );
      assert.ok(cleared.logs.some((l) => l.reflection === note));
      assert.ok(
        cleared.entries.some((e) => e.delta === -2 && e.chapter === 21),
      );
    },
  );
  await t.test(
    "여러 권 저장은 전체 검증 후 한 번만 반영하고 묵상은 권별로 분리한다",
    async () => {
      const batch = {
        type: "readBatch",
        sheet: first,
        date: today(),
        selections: [
          { book: 1, chapters: [7, 10, 7], reflection: "  창세기 묵상  " },
          { book: 40, chapters: [7], reflection: "마태복음 묵상" },
        ],
      };
      const cmd = (book: number, chapter: number) => ({
        ...batch,
        selections: [batch.selections[0], { book, chapters: [chapter] }],
      });
      const total = my(await get(plain)).total;
      await assert.rejects(change(plain, cmd(40, 29)), denies(400));
      await assert.rejects(change(plain, cmd(1, 8)), denies(400));
      await assert.rejects(change(editor, batch, "대리 기록"), denies(403));
      await assert.rejects(
        change(plain, { ...batch, date: year - 1 + "-01-01" }),
        denies(400),
      );
      assert.equal(my(await get(plain)).total, total);
      const requestId = randomUUID();
      const submit = () => change(plain, batch, undefined, requestId);
      assert.deepEqual(await submit(), { added: 3 });
      await submit();
      const saved = await get(plain);
      assert.equal(my(saved).total, total + 3);
      const logs = saved.logs.slice(0, 2);
      assert.equal(logs[0].detail.mutationId, logs[1].detail.mutationId);
      for (const { book, reflection } of batch.selections) {
        const log = logs.find((l) => l.detail.bookId === book)!;
        assert.equal(log.reflection, reflection.trim());
        assert.ok(!JSON.stringify(log.detail).includes("묵상"));
      }
      const proxy = await get(editor, "member=" + member);
      assert.ok(!JSON.stringify(proxy).includes("묵상"));
      const entries = saved.entries.filter(
        (e) => e.reflection && [1, 40].includes(e.book_id),
      );
      assert.equal(entries.length, 3);
      for (const e of entries)
        await change(plain, minus(first, e.book_id, e.chapter));
      const after = await get(plain);
      assert.equal(my(after).total, total);
      assert.ok(after.logs.some((l) => l.reflection === "마태복음 묵상"));
    },
  );
  await t.test("연도 재개설, 마감 권한 및 관리자 정정", async () => {
    const closed = { type: "year", year, closed: true };
    await change(admin, closed, "마감");
    await assert.rejects(change(plain, read), denies(403));
    await assert.rejects(change(admin, read), denies(400));
    await change(admin, read, "마감 후 정정");
    for (let i = 0; i < 2; i++)
      await change(admin, { ...closed, closed: false }, "재개");
    assert.equal((await get(plain)).sheets.length, 2);
  });
  await t.test(
    "읽기표 생성·변경, 같은 장의 추가·차감을 한 트랜잭션에서 처리한다",
    async () => {
      const sheet = (await get(plain)).sheets.find((s) => s.id === first)!;
      const newId = randomUUID();
      const firstDate = year + "-01-01";
      const initial = (await get(plain, "sheet=" + first)).entries;
      const one = initial.find((e) => e.book_id === 1 && e.chapter === 1)!;
      const command = {
        type: "readingBatch",
        member,
        year,
        sheets: [
          {
            id: first,
            settings: {
              before: { name: sheet.name, archived: false },
              name: "수정한 표",
              archived: false,
            },
            additions: [
              {
                book: one.book_id,
                chapters: [one.chapter, one.chapter],
                date: today(),
                reflection: "기존 표 묵상",
              },
            ],
            decrements: [{ book: 1, chapter: 2, count: 1, expected: 2 }],
          },
          {
            id: newId,
            settings: { before: null, name: "신규 표", archived: false },
            additions: [
              {
                book: one.book_id,
                chapters: [one.chapter],
                date: today(),
                reflection: "새 표 묵상",
              },
            ],
            changes: [],
          },
        ],
      };
      const malformed = {
        ...command,
        sheets: [
          command.sheets[0],
          {
            ...command.sheets[1],
            additions: [{ book: 1, chapters: [51], date: firstDate }],
          },
        ],
      };
      await assert.rejects(change(plain, malformed), denies(400));
      await assert.rejects(change(editor, command), denies(403));
      await assert.rejects(change(editor, command, "대리 저장"), denies(403));
      await assert.rejects(change(other, command, "대리 저장"), denies(403));
      const before = await get(plain, "sheet=" + first);
      assert.deepEqual(before.entries, initial);
      assert.equal(before.sheet?.name, sheet.name);
      assert.ok(!before.sheets.some((s) => s.id === newId));
      const requestId = randomUUID();
      for (let i = 0; i < 2; i++)
        assert.deepEqual(await change(plain, command, undefined, requestId), {
          added: 2,
          decremented: 1,
          created: 1,
          edited: 1,
        });
      const saved = await get(plain);
      assert.equal(saved.ownerStats.total, before.ownerStats.total + 1);
      assert.equal(saved.sheets.find((s) => s.id === first)?.name, "수정한 표");
      const recent = saved.logs.slice(0, 6);
      for (const [action, name, note] of [
        ["읽기 추가", "신규 표", "새 표 묵상"],
        ["읽기 추가", "수정한 표", "기존 표 묵상"],
      ]) {
        const l = recent.find(
          (l) => l.action === action && l.detail.sheet === name,
        );
        assert.equal(l?.reflection, note);
        assert.ok(!JSON.stringify(l?.detail).includes(note));
      }
      assert.equal(
        recent.find((l) => l.action === "읽기 차감")?.reflection,
        null,
      );
      const proxy = minus(first, 1, 2);
      await assert.rejects(
        change(admin, minus(second, 1, 2), "부서 차감"),
        denies(409),
      );
      await assert.rejects(change(editor, proxy, "차감"), denies(403));
      await assert.rejects(change(admin, proxy), denies(400));
      await change(admin, proxy, "부서 차감");
      assert.ok(
        (await get(plain)).entries.some((e) => e.reflection === "기존 표 묵상"),
      );
      assert.ok(
        !JSON.stringify(await get(editor, "member=" + member)).includes(
          "기존 표 묵상",
        ),
      );
      await assert.rejects(change(plain, proxy), denies(409));
    },
  );
  await t.test(
    "화면별 조회는 필요한 데이터만 반환하고 대리 입력과 관리자 권한을 재검사한다",
    async () => {
      const view = (token: string, scope: Screen, q = "") =>
        transaction(
          async (db) =>
            dashboard(
              db,
              await authenticate(db, token),
              new URLSearchParams(q),
              scope,
            ),
          true,
        );
      const full = await get(plain);
      const home = await view(plain, "home");
      assert.deepEqual(home.ownerStats, my(full));
      assert.equal(home.firstSheetId, full.sheets.find((s) => !s.archived)?.id);
      assert.equal(home.entries.length, 4);
      assert.equal(home.logs.length, 0);
      const ranking = await view(plain, "rankings");
      assert.ok(!("standings" in ranking));
      assert.deepEqual(ranking.teams, full.teams);
      assert.deepEqual(
        [ranking.sheets, ranking.entries, ranking.logs, ranking.members],
        [[], [], [], []],
      );
      const reading = await view(plain, "reading", "sheet=" + first);
      assert.deepEqual(reading.ownerStats, full.ownerStats);
      assert.equal(
        reading.roster.length + reading.teams.length + reading.logs.length,
        0,
      );
      assert.ok(Object.keys(reading.counts).length);
      const proxy = await view(editor, "reading", "member=" + member);
      assert.ok(proxy.entries.every((e) => e.reflection === null));
      assert.ok(proxy.logs.every((e) => e.reflection === null));
      await assert.rejects(
        view(other, "reading", "member=" + member),
        denies(403),
      );
      await assert.rejects(view(plain, "admin"), denies(403));
      const profile = await view(plain, "profile");
      assert.deepEqual(profile.logs, full.logs);
      assert.equal(profile.entries.length, 0);
      const members = await view(admin, "admin");
      assert.ok(members.members.length > 0);
      assert.equal(members.logs.length + members.entries.length, 0);
    },
  );
  await t.test(
    "서로 다른 두 표의 동시 저장과 연간 집계 부서 이동 후 집계값이 일치한다",
    async () => {
      const original = await get(plain);
      const write = (id: string) =>
        change(plain, {
          type: "readingBatch",
          member,
          year,
          sheets: [
            {
              id,
              additions: [{ book: 19, chapters: [150], date: today() }],
              changes: [],
            },
          ],
        });
      await Promise.all([write(first), write(second)]);
      const result = await get(plain);
      assert.equal(result.ownerStats.total, original.ownerStats.total + 2);
      assert.equal(result.ownerStats.count, original.ownerStats.count + 1);
      assert.equal(dept(result).total, dept(original).total + 2);
      const moved = (await get(other)).me.department_id;
      const move = (department: string | null) =>
        change(
          admin,
          {
            type: "participation",
            year,
            id: member,
            department,
            included: true,
          },
          "연간 이동",
        );
      await move(moved);
      const after = await get(plain);
      assert.deepEqual(after.teams, result.teams);
      await move(original.me.department_id);
    },
  );
  await t.test(
    "화면 조회 4회, 일괄 저장과 갱신은 총 8회의 DB 통신으로 끝난다",
    async (t) => {
      const watched = t.mock.method(Client.prototype, "query");
      const query = "screen=reading&sheet=" + first;
      const edge = url("youth_app");
      const state = (await execute(
        { action: "state", session: plain, query },
        null,
        edge,
      )) as typeof before;
      assert.equal(watched.mock.callCount(), 4);
      watched.mock.resetCalls();
      const request = {
        action: "change" as const,
        session: plain,
        query,
        body: {
          requestId: randomUUID(),
          command: {
            type: "readingBatch",
            year,
            member,
            sheets: [
              {
                id: first,
                changes: [],
                additions: [{ book: 19, chapters: [3, 4], date: today() }],
              },
            ],
          },
        },
      };
      const result = (await execute(request, null, edge)) as {
        state: typeof before;
      };
      assert.equal(watched.mock.callCount(), 8);
      assert.equal(result.state.ownerStats.total, state.ownerStats.total + 2);
      assert.equal(result.state.counts["19-3"], 1);
      const replay = (await execute(request, null, edge)) as typeof result;
      assert.equal(
        replay.state.ownerStats.total,
        result.state.ownerStats.total,
      );
    },
  );
  await t.test(
    "계획은 연도·부서별로 분리되고 권한, 수정 충돌과 공통 복원을 검사한다",
    async () => {
      const shared = (await get(plain, "year=2027")).plan!;
      const dept = before.me.department_id!;
      assert.equal(Object.keys(shared.days).length, 330);
      const edit = {
        type: "plan",
        year: 2027,
        department: dept,
        version: shared.version,
        title: "부서별 통독",
        days: { "2027-01-02": [{ book: 1, start: 1, end: 2 }] },
      };
      await assert.rejects(change(plain, edit), denies(403));
      await assert.rejects(change(other, edit), denies(403));
      await assert.rejects(
        change(editor, { ...edit, department: null }),
        denies(403),
      );
      await assert.rejects(
        change(admin, {
          ...edit,
          days: { "2026-12-31": edit.days["2027-01-02"] },
        }),
        denies(400),
      );
      const key = randomUUID();
      await change(editor, edit, undefined, key);
      await change(editor, edit, undefined, key);
      const custom = (await get(plain, "year=2027")).plan!;
      assert.equal(custom.department_id, dept);
      assert.deepEqual(custom.days, edit.days);
      assert.deepEqual((await get(other, "year=2027")).plan, shared);
      await assert.rejects(change(editor, edit), denies(409));
      await change(admin, {
        type: "inheritPlan",
        department: dept,
        year: 2027,
        version: custom.version,
      });
      assert.deepEqual((await get(plain, "year=2027")).plan, shared);
      await change(admin, {
        ...edit,
        department: null,
        days: shared.days,
        title: shared.title,
      });
      assert.deepEqual((await get(other, "year=2027")).plan?.days, shared.days);
    },
  );
  await t.test(
    "월별 장수, 재독 시 최근 날짜부터 차감, 동점 및 공개 범위",
    async () => {
      const y = year - 2;
      await change(admin, { type: "year", year: y, closed: false });
      const view = (month: number, token = plain) =>
        get(token, "year=" + y + "&month=" + month);
      const empty = await view(1);
      assert.equal(empty.teams.length, 3);
      assert.ok(empty.teams.every((t) => t.total === 0 && t.rank === 1));
      const sheet = empty.sheets[0].id;
      const write = {
        type: "readingBatch",
        member,
        year: y,
        sheets: [
          {
            id: sheet,
            changes: [],
            additions: [
              {
                book: 1,
                chapters: [1, 1, 2],
                date: y + "-01-31",
                reflection: "개인 노트",
              },
              { book: 1, chapters: [1, 3, 4], date: y + "-02-01" },
            ],
          },
        ],
      };
      const key = randomUUID();
      await change(plain, write, undefined, key);
      await change(plain, write, undefined, key);
      const jan = await view(1);
      assert.equal(dept(jan).total, 2);
      assert.equal(jan.monthly, 2);
      assert.equal(jan.ownerStats.total, 5);
      assert.equal(jan.ownerStats.count, 4);
      assert.equal(dept(await view(2)).total, 3);
      const department = before.me.department_id!;
      const detail = (session: string) =>
        execute(
          {
            action: "state",
            query:
              "screen=departments&year=" +
              y +
              "&month=1&department=" +
              department,
            session,
          },
          null,
        ) as Promise<typeof before>;
      for (const token of [plain, other]) {
        const masked = await detail(token);
        assert.deepEqual(masked.roster, []);
        assert.deepEqual(masked.members, []);
        assert.ok(!JSON.stringify(masked).includes("개인 노트"));
      }
      const roster = await detail(editor);
      assert.equal(roster.roster.find((r) => r.id === member)?.monthly, 2);
      assert.ok(roster.roster.every((r) => r.department_id === department));
      await change(plain, minus(sheet, 1, 1, 2, 1, y));
      assert.equal(dept(await view(1)).total, 2);
      assert.equal(dept(await view(2)).total, 2);
      assert.equal((await view(2)).ownerStats.count, 4);
      const remove = minus(sheet, 1, 1, 1, 1, y);
      remove.sheets[0].decrements.push({
        book: 1,
        chapter: 2,
        count: 1,
        expected: 1,
      });
      await change(plain, remove);
      const after = await view(1);
      assert.equal(dept(after).total, 0);
      assert.equal(after.ownerStats.count, 2);
      assert.ok(!after.completed.includes("1-2"));
      assert.ok(
        after.entries.some(
          (e) =>
            e.delta === -1 &&
            e.chapter === 1 &&
            e.end_chapter === 2 &&
            e.date === y + "-01-31",
        ),
      );
      assert.equal(dept(await view(2)).total, 2);
      await assert.rejects(view(13), denies(400));
      await assert.rejects(
        change(
          editor,
          { type: "editSheet", sheet, name: "변경", archived: true },
          "변경",
        ),
        denies(403),
      );
    },
  );
  await t.test("이동 시 권한 회수, 과거 집계 유지 및 세션 폐기", async () => {
    const e = (await get(editor)).me;
    await change(admin, { type: "year", year: year + 1, closed: false });
    const assigned = (date: string) =>
      transaction(
        (db) =>
          db.one<{ department_id: string }>(
            "select department_id from monthly_readers where member_id=$1 and period=$2",
            [e.id, date],
          ),
        true,
      );
    const monthStart = today().slice(0, 7) + "-01";
    assert.equal((await assigned(monthStart)).department_id, e.department_id);
    const edit = {
      type: "editMember",
      id: e.id,
      name: e.name,
      login: e.login_name,
      department: (await get(other)).me.department_id,
      active: true,
      admin: false,
      editor: true,
    };
    await change(admin, edit);
    assert.equal((await assigned(monthStart)).department_id, e.department_id);
    assert.equal(
      (await assigned(year + 1 + "-01-01")).department_id,
      edit.department,
    );
    assert.equal((await get(editor)).me.editor, false);
    await assert.rejects(change(editor, read, "정정"), denies(403));
    assert.equal(
      (await get(admin)).members.find((m) => m.id === e.id)?.department_id,
      edit.department,
    );
    await assert.rejects(get(editor, "member=" + member), denies(403));
    await change(admin, { ...edit, active: false });
    await assert.rejects(get(editor), denies(401));
  });
  await t.test("임시 비밀번호 제한 및 변경 후 재로그인", async () => {
    await change(admin, {
      type: "createMember",
      name: "박지훈",
      login: "박지훈2",
      password: "initial123",
      department: null,
    });
    const temp = await sign("박지훈2", "initial123");
    await assert.rejects(get(temp), denies(428));
    await transaction(async (db) =>
      changePassword(
        db,
        await authenticate(db, temp, true),
        "initial123",
        "changed1234",
      ),
    );
    await assert.rejects(get(temp), denies(401));
    assert.equal(
      (await get(await sign("박지훈2", "changed1234"))).sheets.length,
      1,
    );
  });
  await t.test("모든 장을 여러 표로 나누어 기록하면 통합 1독", async () => {
    await transaction(async (db) =>
      db.all(
        `insert into reading_events(sheet_id,year,book_id,chapter,read_date,recorded_by)
 select case when book_id<=39 then $1::uuid else $2::uuid end,$3,book_id,chapter,$4,$5 from bible_chapters`,
        [first, second, year, today(), member],
      ),
    );
    const result = await get(plain);
    assert.equal(my(result).rounds, 1);
    assert.equal(my(result).count, 1189);
    assert.ok(result.sheets.every((s) => s.rounds === 0));
  });
  await t.test(
    "한 요청으로 66권 1,189장과 각 권의 묵상을 저장한다",
    async () => {
      const sheet = (await get(other)).sheets[0].id;
      const reading = {
        type: "readBatch",
        sheet,
        date: today(),
        selections: books.map((b) => ({
          book: b.id,
          chapters: Array.from({ length: b.size }, (_, i) => i + 1),
          reflection: b.name.padEnd(2000, "가"),
        })),
      };
      assert.deepEqual(await change(other, reading), { added: 1189 });
      const saved = await get(other, "sheet=" + sheet);
      assert.equal(saved.sheet?.rounds, 1);
      const physical = await transaction(
        (db) =>
          db.one(
            "select count(*)::int as rows from reading_events where sheet_id=$1 and reflection is not null",
            [sheet],
          ),
        true,
      );
      assert.equal(physical.rows, 66);
      assert.equal(saved.logs.filter((l) => l.reflection).length, 66);
    },
  );
  await t.test(
    "기존 기록으로 집계표를 다시 채워도 개인 진도와 부서 순위, 묵상 이력이 같다",
    async () => {
      const before = await get(plain);
      const db = new Client({ connectionString: url("postgres") });
      await db.connect();
      try {
        // This cluster is isolated and freshly seeded for the current test run.
        const sql = readFileSync(
          "supabase/sql-editor/add-reading-totals.sql",
          "utf8",
        );
        await db.query(
          "truncate youth.member_reading_totals,youth.department_reading_totals",
        );
        await db.query(sql);
        await db.query(sql);
      } finally {
        await db.end();
      }
      const after = await get(plain);
      assert.deepEqual(after.teams, before.teams);
      assert.deepEqual(after.ownerStats, before.ownerStats);
      assert.deepEqual(after.entries, before.entries);
      assert.deepEqual(after.logs, before.logs);
    },
  );
});
