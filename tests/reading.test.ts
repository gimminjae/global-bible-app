import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { provision } from "../scripts/provision";
import { transaction, HttpError } from "../src/server/db";
import { login, authenticate, changePassword } from "../src/server/auth";
import { mutate, input } from "../src/server/commands";
import { dashboard } from "../src/server/dashboard";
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
  const my = (d: typeof before) => d.standings.find((m) => m.id === member)!;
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
      assert.equal(dept(before).size, 4);
      assert.deepEqual(before.members, []);
      await assert.rejects(get(other, "member=" + member), denies(403));
      await assert.rejects(change(other, read, "정정"), denies(403));
      await assert.rejects(change(editor, read), denies(400));
      await assert.rejects(
        change(plain, { type: "year", year, closed: true }),
        denies(403),
      );
      assert.equal((await get(plain)).sheets.length, 2);
      await change(editor, read, "대리 등록");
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
    assert.equal(dept(after).size, 4);
    assert.equal(dept(after).count, dept(before).count + 3);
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
  await t.test("동시 취소 시 한 번만 반영, 날짜 정정, 장별 조회", async () => {
    const sheet = await get(plain, "sheet=" + second + "&book=1&chapter=3");
    assert.equal(sheet.entries.length, 1);
    const c = { type: "void", entry: sheet.entries[0].id };
    const outcomes = await Promise.allSettled([
      change(plain, c),
      change(plain, c),
    ]);
    assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
    const after = await get(plain);
    assert.equal(my(after).count, 2);
    await change(plain, {
      type: "correct",
      entry: after.entries[0].id,
      date: year + "-01-01",
    });
    assert.equal(my(await get(plain)).total, 3);
  });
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
    assert.equal(my(excluded), undefined);
    assert.equal(excluded.ownerStats.count, 2);
    assert.equal(dept(excluded).size, 3);
    await change(admin, { ...eligibility, included: true }, "다시 포함");
  });
  await t.test(
    "회차별 묵상과 개인 이력, 대리 수정 시 비공개 및 내용 보존",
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
        2,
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
      const correct = {
        type: "correct",
        entry: original.id,
        date: year + "-01-01",
      };
      for (const token of [editor, admin]) {
        const proxy = await get(
          token,
          "member=" + member + "&" + filter + (token === admin ? "&all=1" : ""),
        );
        assert.equal(proxy.entries.length, 2);
        assert.ok(proxy.entries.every((e) => e.reflection === null));
        assert.ok(!JSON.stringify(proxy).includes("묵상 첫 줄"));
        await assert.rejects(
          change(token, { ...correct, reflection: "" }, "정정"),
          denies(403),
        );
      }
      await change(editor, correct, "읽은 날짜 확인");
      const corrected = (await chapter()).find((e) => e.id !== repeat.id)!;
      assert.equal(corrected.reflection, note);
      assert.equal(corrected.date, correct.date);
      await change(plain, { ...correct, entry: repeat.id, reflection: "  " });
      assert.equal(
        (await chapter()).find((e) => e.id !== corrected.id)?.reflection,
        null,
      );
      assert.equal(my(await get(plain)).total, total + 3);
      for (const e of (await get(plain)).entries.filter(
        (e) => e.book_id === 66,
      ))
        await change(plain, { type: "void", entry: e.id });
      const cleared = await get(plain);
      assert.ok(cleared.logs.every((l) => l.reflection === null));
      assert.equal(my(cleared).total, total);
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
      const entries = saved.entries.filter((e) => e.reflection);
      assert.equal(entries.length, 3);
      for (const e of entries.filter((e) => e.book_id === 1))
        await change(plain, { type: "void", entry: e.id });
      const after = await get(plain);
      assert.equal(
        after.logs.find((l) => l.detail.bookId === 1)?.reflection,
        null,
      );
      assert.equal(
        after.logs.find((l) => l.detail.bookId === 40)?.reflection,
        "마태복음 묵상",
      );
      await change(plain, {
        type: "void",
        entry: entries.find((e) => e.book_id === 40)!.id,
      });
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
    "읽기표 생성·변경, 같은 장의 추가·정정·취소를 한 트랜잭션에서 처리한다",
    async () => {
      const sheet = (await get(plain)).sheets.find((s) => s.id === first)!;
      const newId = randomUUID();
      const firstDate = year + "-01-01";
      const initial = (await get(plain, "sheet=" + first)).entries;
      const [one, two] = initial;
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
            changes: [
              {
                type: "correct",
                entry: one.id,
                date: firstDate,
                reflection: "정정한 묵상",
              },
              { type: "void", entry: two.id },
            ],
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
      await assert.rejects(change(editor, command), denies(400));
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
          corrected: 1,
          voided: 1,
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
        ["읽기 기록 수정", "수정한 표", "정정한 묵상"],
      ]) {
        const l = recent.find(
          (l) => l.action === action && l.detail.sheet === name,
        );
        assert.equal(l?.reflection, note);
        assert.ok(!JSON.stringify(l?.detail).includes(note));
      }
      assert.equal(
        recent.find((l) => l.action === "읽기 취소")?.reflection,
        null,
      );
      const corrected = saved.entries.find(
        (e) => e.reflection === "정정한 묵상",
      )!;
      const proxy = {
        type: "readingBatch",
        member,
        year,
        sheets: [
          {
            id: first,
            additions: [],
            changes: [{ type: "correct", entry: corrected.id, date: today() }],
          },
        ],
      };
      await assert.rejects(
        change(
          editor,
          { ...proxy, sheets: [{ ...proxy.sheets[0], id: second }] },
          "부서 정정",
        ),
        denies(409),
      );
      await change(editor, proxy, "부서 정정");
      assert.ok(
        (await get(plain)).entries.some((e) => e.reflection === "정정한 묵상"),
      );
      assert.ok(
        !JSON.stringify(await get(editor, "member=" + member)).includes(
          "정정한 묵상",
        ),
      );
      await assert.rejects(change(plain, proxy), denies(409));
    },
  );
  await t.test("이동 시 권한 회수, 과거 집계 유지 및 세션 폐기", async () => {
    const e = (await get(editor)).me;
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
    assert.equal((await get(editor)).me.editor, false);
    await assert.rejects(change(editor, read, "정정"), denies(403));
    assert.equal(
      (await get(plain)).standings.find((m) => m.id === e.id)?.group_id,
      e.department_id,
    );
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
      assert.equal(saved.logs.filter((l) => l.reflection).length, 66);
    },
  );
});
