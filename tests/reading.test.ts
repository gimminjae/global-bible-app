import {
  balance,
  outfits,
  props,
  scenes,
  hairs,
  expressions,
  initialLook,
  netPoints,
  type Look,
  purchases,
  starterLook,
} from "../src/domain/avatar";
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
import {
  login,
  authenticate,
  changePassword,
  withAvatar,
} from "../src/server/auth";
import { mutate, input } from "../src/server/commands";
import { dashboard, type Screen } from "../src/server/dashboard";
import { execute } from "../src/server/actions";
import { books, today, currentYear } from "../src/domain/common";

test("추가 의상·소품·배경·얼굴 40종은 모두 개별 가격과 고유한 구매 ID를 갖는다", () => {
  const codes = [
    ...Object.keys(outfits),
    ...Object.keys(props),
    ...[...scenes, ...hairs, ...expressions].map((i) => i.id),
  ];
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(new Set(scenes.map((s) => s.index)).size, scenes.length);
  const outfitsToCheck = [
    "bee",
    "berry",
    "choir",
    "jonah",
    "hannah",
    "deborah",
    "abraham",
    "paul",
    "aaron",
    "angel",
  ] as const;
  const propsToCheck = [
    "envelope",
    "posy",
    "pot",
    "jar",
    "anchor",
    "tambourine",
    "crook",
    "rainbow",
    "whale",
    "ark",
  ] as const;
  const ids = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const look = {
      ...initialLook,
      outfit: outfitsToCheck[i],
      prop: propsToCheck[i],
      background: 12 + i,
      hair: 6 + (i % 5),
      expression: 5 + (i % 5),
    };
    assert.ok(
      input.safeParse({
        requestId: randomUUID(),
        command: {
          type: "saveAvatar",
          visible: true,
          version: null,
          expectedCost: 0,
          look,
        },
      }).success,
    );
    const price = purchases(look, []);
    assert.equal(price.length, 5);
    for (const item of price) {
      assert.ok(item.price > 0);
      ids.add(item.id);
    }
    assert.deepEqual(purchases(look, [...ids]), []);
  }
  assert.equal(ids.size, 40);
});

test("회원별 기본 모습은 고정되고 무료 아이템만 사용한다", () => {
  const samples = [0, -1, -2147483648, 123, 8091, 2147483647];
  for (const seed of samples) {
    const look = starterLook(seed);
    assert.deepEqual(look, starterLook(seed));
    assert.deepEqual(purchases(look, []), []);
    assert.ok(
      input.safeParse({
        command: {
          type: "saveAvatar",
          look,
          expectedCost: 0,
          visible: true,
          version: null,
        },
        requestId: randomUUID(),
      }).success,
    );
  }
  assert.notDeepEqual(starterLook(0), starterLook(1));
});

test("기존 사진은 사진을 볼 수 있는 곳에서만 우선하며 숨긴 아바타는 기본 모습으로 대체하지 않는다", () => {
  const picture = withAvatar({
    photo: "uploaded",
    avatar: null,
    avatar_seed: 0,
  });
  assert.deepEqual(picture, {
    photo: "uploaded",
    avatar: starterLook(0),
    preferPhoto: true,
  });
  assert.deepEqual(withAvatar({ avatar: null, avatar_seed: 0 }), {
    avatar: starterLook(0),
  });
  assert.deepEqual(withAvatar({ avatar: null, avatar_seed: null }), {
    avatar: null,
  });
  assert.deepEqual(
    withAvatar({ avatar: initialLook, photo: "uploaded", avatar_seed: null }),
    { avatar: initialLook, photo: "uploaded" },
  );
});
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
    ) as Promise<{ id: string; preview?: Look }>;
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
  const buy = {
    type: "saveAvatar",
    version: null,
    visible: true,
    expectedCost: 17,
    look: { ...initialLook, outfit: "david", prop: "lamb" },
  };
  await t.test(
    "포인트가 없으면 유료 아이템을 저장할 수 없고, 다른 계정이나 임의 아이템을 지정할 수 없다",
    async () => {
      assert.ok(before.me.avatar);
      assert.deepEqual((await get(plain)).me.avatar, before.me.avatar);
      assert.deepEqual(purchases(before.me.avatar, []), []);
      assert.deepEqual(
        (await get(admin)).members.find((m) => m.id === member)?.avatar,
        before.me.avatar,
      );
      assert.deepEqual(
        (await get(editor)).roster.find((m) => m.id === member)?.avatar,
        before.me.avatar,
      );
      assert.deepEqual(
        (await get(editor, "member=" + member)).owner.avatar,
        before.me.avatar,
      );
      assert.ok(!JSON.stringify(before).includes("avatar_seed"));
      assert.equal(before.wallet.look, null);
      assert.equal(balance(before.wallet), 0);
      await assert.rejects(change(plain, buy), denies(409));
      for (const invalid of [
        { member },
        { look: { ...initialLook, prop: "fake" } },
        { look: { ...initialLook, outfit: "fake" } },
        { look: { ...initialLook, skin: 5 } },
      ]) {
        assert.equal(
          input.safeParse({
            command: { ...buy, ...invalid },
            requestId: randomUUID(),
          }).success,
          false,
        );
      }
      assert.deepEqual((await get(plain)).wallet, before.wallet);
    },
  );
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
      const byAdmin = await get(plain);
      const actor = (await get(admin)).me;
      assert.equal(byAdmin.logs[0].reason, "대리 등록");
      assert.deepEqual(byAdmin.logs[0].avatar, actor.avatar);
      assert.deepEqual(byAdmin.entries[0].avatar, actor.avatar);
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
      assert.equal(saved.wallet.chapters, initial.wallet.chapters + 10);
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
          [1, 3, 3, null],
          [4, 4, 1, null],
        ],
      );
      assert.ok(
        saved.logs.some((l) => l.detail.reads === 3 && l.reflection === null),
      );
      await change(plain, minus(first, 2, 2, 3, 1));
      const updated = await get(plain, "sheet=" + first);
      assert.equal(updated.counts["2-2"], 2);
      assert.equal(updated.monthly, initial.monthly + 9);
      assert.equal(updated.wallet.chapters, initial.wallet.chapters + 9);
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
  await t.test("새 묵상 메모 차단 및 기존 비공개 묵상 보존", async () => {
    const note = "묵상 첫 줄\n주어진 하루에 감사하기";
    const range = {
      ...read,
      book: 66,
      chapters: [20, 21],
    };
    const filter = "sheet=" + first + "&book=66&chapter=21";
    const chapter = async () => (await get(plain, filter)).entries;
    const total = my(await get(plain)).total;
    assert.equal(
      input.safeParse({
        command: { ...range, reflection: note },
        requestId: randomUUID(),
      }).success,
      false,
    );
    await assert.rejects(change(editor, range, "대리 기록"), denies(403));
    await change(plain, range);
    // Recreate a private note written before the switch to public comments.
    const legacy = new Client({ connectionString: url("postgres") });
    await legacy.connect();
    try {
      await legacy.query(
        "update youth.reading_events set reflection=$1 where id=$2",
        [note, (await chapter())[0].id],
      );
    } finally {
      await legacy.end();
    }
    const saved = await get(plain);
    assert.equal(saved.entries.filter((e) => e.reflection === note).length, 1);
    assert.equal(saved.logs[0].reflection, note);
    assert.ok(!JSON.stringify(saved.logs[0].detail).includes("묵상 첫 줄"));
    await change(plain, {
      ...range,
      chapters: [21],
    });
    const [repeat, original] = await chapter();
    assert.equal(repeat.reflection, null);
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
    assert.ok(cleared.entries.some((e) => e.delta === -2 && e.chapter === 21));
  });
  await t.test("여러 권 저장은 전체 검증 후 한 번만 반영한다", async () => {
    const batch = {
      type: "readBatch",
      sheet: first,
      date: today(),
      selections: [
        { book: 1, chapters: [7, 10, 7] },
        { book: 40, chapters: [7] },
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
    for (const { book } of batch.selections) {
      const log = logs.find((l) => l.detail.bookId === book)!;
      assert.equal(log.reflection, null);
      assert.ok(!JSON.stringify(log.detail).includes("묵상"));
    }
    const proxy = await get(editor, "member=" + member);
    assert.ok(!JSON.stringify(proxy).includes("묵상"));
    const entries = saved.entries.filter(
      (e) =>
        e.delta === 1 &&
        ((e.book_id === 1 && [7, 10].includes(e.chapter)) ||
          (e.book_id === 40 && e.chapter === 7)),
    );
    assert.equal(entries.length, 3);
    for (const e of entries)
      await change(plain, minus(first, e.book_id, e.chapter));
    const after = await get(plain);
    assert.equal(my(after).total, total);
  });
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
      for (const [action, name] of [
        ["읽기 추가", "신규 표"],
        ["읽기 추가", "수정한 표"],
      ]) {
        const l = recent.find(
          (l) => l.action === action && l.detail.sheet === name,
        );
        assert.equal(l?.reflection, null);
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
      const direct = await view(plain, "reading", "primary=1");
      assert.equal(direct.sheet?.id, first);
      assert.deepEqual(direct.counts, reading.counts);
      assert.equal(direct.plan, null);
      assert.equal((await view(plain, "reading")).sheet, null);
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
    async (t) => {
      const shared = (await get(plain, "year=2027")).plan!;
      const dept = before.me.department_id!;
      assert.equal(Object.keys(shared.days).length, 330);
      const edit = {
        type: "plan",
        year: 2027,
        department: dept,
        version: shared.version,
        title: "부서별 통독",
        days: { ...shared.days, "2027-01-02": [{ book: 1, start: 1, end: 2 }] },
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
      await assert.rejects(
        change(editor, {
          ...edit,
          days: { "2027-01-02": edit.days["2027-01-02"] },
        }),
        denies(403),
      );
      const key = randomUUID();
      await change(editor, edit, undefined, key);
      await change(editor, edit, undefined, key);
      const custom = (await get(plain, "year=2027")).plan!;
      assert.equal(custom.department_id, dept);
      assert.deepEqual(custom.days, edit.days);
      const target = { year: 2027, department: dept, version: custom.version };
      await assert.rejects(
        change(editor, {
          type: "deletePlanDays",
          ...target,
          dates: ["2027-01-02", "2027-02-01"],
        }),
        denies(403),
      );
      await assert.rejects(
        change(editor, { type: "inheritPlan", ...target }),
        denies(403),
      );
      assert.deepEqual((await get(other, "year=2027")).plan, shared);
      await assert.rejects(change(editor, edit), denies(409));
      await t.test(
        "체크와 무관한 날짜별 공개 댓글, 부서별 본문과 작성자 권한",
        async () => {
          // Keep the live posting scenario open when the 2027 plan has expired.
          const discussionYear = Math.max(2028, year + 1);
          const day = discussionYear + "-01-02";
          await change(admin, {
            type: "year",
            year: discussionYear,
            closed: false,
          });
          const future = {
            ...edit,
            year: discussionYear,
            version: null,
            department: null,
            days: { [day]: [{ book: 1, start: 1, end: 3 }] },
          };
          await change(admin, future);
          const base = await get(plain, "year=" + discussionYear);
          await change(editor, {
            ...future,
            department: dept,
            version: base.plan!.version,
            days: { [day]: edit.days["2027-01-02"] },
          });
          const mission = (token: string, date = day, page = 0) =>
            transaction(
              async (db) =>
                dashboard(
                  db,
                  await authenticate(db, token),
                  new URLSearchParams({ day: date, page: String(page) }),
                  "mission",
                ),
              true,
            );

          const initial = await mission(plain);
          const command = {
            type: "addComment",
            version: initial.plan!.version,
            day,
            body: "  말씀을 읽고\n감사합니다.  ",
          };
          const requestId = randomUUID();
          const post = () => change(plain, command, undefined, requestId);
          assert.equal(initial.comments.length, 0);
          assert.equal(initial.completed.length, 0);
          for (const invalid of [
            { body: "  " },
            { day: "2027-02-29" },
            { body: "가".repeat(2001) },
            { author_id: member },
          ]) {
            assert.equal(
              input.safeParse({
                requestId,
                command: { ...command, ...invalid },
              }).success,
              false,
            );
          }
          await assert.rejects(
            change(plain, { ...command, day: discussionYear + "-01-03" }),
            denies(400),
          );
          await assert.rejects(change(other, command), denies(409));
          const { id } = await post();
          assert.equal((await post()).id, id);
          const mine = await mission(plain);
          assert.equal(mine.comments[0].mine, true);
          assert.equal(mine.wallet.comments, initial.wallet.comments + 1);
          assert.equal(
            (await get(plain)).wallet.comments,
            mine.wallet.comments,
          );
          assert.equal(mine.commentCounts[day], 1);
          assert.deepEqual(mine.completed, initial.completed);
          assert.deepEqual(mine.counts, initial.counts);
          const peer = await mission(other);
          assert.notEqual(peer.me.department_id, mine.me.department_id);
          assert.equal(peer.comments.length, 1);
          assert.equal(peer.comments[0].name, mine.me.name);
          assert.equal(peer.comments[0].body, command.body.trim());
          assert.equal(peer.comments[0].mine, false);
          assert.deepEqual(peer.comments[0].avatar, before.me.avatar);
          assert.deepEqual(mine.comments[0].avatar, before.me.avatar);
          assert.ok(!JSON.stringify(peer.comments).includes("avatar_seed"));
          const secondAuthor = await change(other, {
            ...command,
            version: peer.plan!.version,
            body: "다른 회원의 묵상",
          });
          const thread = (await mission(editor)).comments;
          assert.equal(thread.length, 2);
          assert.deepEqual(
            thread.find((c) => c.id === secondAuthor.id)?.avatar,
            peer.me.avatar,
          );
          assert.deepEqual(
            thread.find((c) => c.id === id)?.avatar,
            before.me.avatar,
          );
          await change(other, { type: "removeComment", id: secondAuthor.id });
          await change(plain, { ...buy, expectedCost: 0, look: initialLook });
          const publicVersion = (await get(plain)).wallet.version;
          assert.deepEqual(
            (await mission(other)).comments[0].avatar,
            initialLook,
          );
          assert.deepEqual(
            (await get(editor)).roster.find((m) => m.id === member)?.avatar,
            initialLook,
          );
          assert.ok(!("wallet" in peer.comments[0]));
          await change(plain, {
            ...buy,
            expectedCost: 0,
            look: initialLook,
            visible: false,
            version: publicVersion,
          });
          assert.equal((await mission(other)).comments[0].avatar, null);
          assert.equal(
            (await get(editor)).roster.find((m) => m.id === member)?.avatar,
            null,
          );
          assert.equal(
            (await get(admin)).members.find((m) => m.id === member)?.avatar,
            null,
          );
          assert.equal(
            (await get(editor, "member=" + member)).owner.avatar,
            null,
          );
          assert.ok(
            (await get(plain)).entries
              .filter((e) => e.by === before.me.name)
              .every((e) => e.avatar === null),
          );
          assert.equal(peer.comments[0].passage, "창세기 1–2장");
          assert.ok(!JSON.stringify(peer.comments).includes(member));
          assert.ok(!JSON.stringify(peer).includes("묵상 첫 줄"));
          assert.equal(
            (await mission(other, discussionYear + "-01-03")).comments.length,
            0,
          );
          const stats = (session: string, year = discussionYear) =>
            execute(
              {
                action: "state",
                session,
                query: "screen=comment-stats&year=" + year,
              },
              null,
            ) as Promise<typeof before>;
          await assert.rejects(stats(plain), denies(403));
          await assert.rejects(stats(""), denies(401));
          assert.deepEqual(mine.commentStats, []);
          assert.deepEqual((await get(plain)).commentStats, []);
          const report = await stats(other);
          assert.equal(report.commentStats.length, 16);
          assert.ok(
            report.commentStats.some(
              (m) => m.total === 0 && Object.keys(m.months).length === 0,
            ),
          );
          const author = report.commentStats.find((m) => m.id === member)!;
          assert.deepEqual(author, {
            id: member,
            name: mine.me.name,
            avatar: null,
            department_id: dept,
            active: true,
            total: 1,
            months: { "1": 1 },
          });
          assert.equal(
            report.roster.length +
              report.members.length +
              report.comments.length +
              report.entries.length +
              report.logs.length,
            0,
          );
          assert.ok(!JSON.stringify(report).includes("감사합니다."));
          assert.ok(!JSON.stringify(report).includes("묵상 첫 줄"));
          const remove = { type: "removeComment", id };
          for (const token of [editor, admin, other])
            await assert.rejects(change(token, remove), denies(403));
          await change(plain, remove);
          assert.equal(
            (await get(plain)).wallet.comments,
            initial.wallet.comments,
          );
          assert.equal((await mission(other)).comments.length, 0);
          assert.ok(
            (await stats(admin)).commentStats.every((m) => m.total === 0),
          );
        },
      );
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
    "댓글 수는 미션 월과 연도를 구별하며 전체 기간에는 모든 연도를 합산한다",
    async () => {
      const y = year - 3;
      await change(admin, { type: "year", year: y, closed: false });
      const jan = y + "-01-31",
        feb = y + "-02-01";
      await change(admin, {
        type: "plan",
        year: y,
        department: null,
        version: null,
        title: "댓글 집계",
        days: {
          [jan]: [{ book: 1, start: 1, end: 2 }],
          [feb]: [{ book: 1, start: 3, end: 4 }],
        },
      });
      const past = await get(plain, "year=" + y);
      const late = {
        type: "addComment",
        version: past.plan!.version,
        day: jan,
        body: "마감 후",
      };
      for (const user of [plain, admin, other])
        await assert.rejects(change(user, late), denies(409));
      assert.deepEqual((await get(plain)).wallet, past.wallet);
      // Seed comments that predate the cutoff. Existing activity is still counted and deletable.
      const add = async (session: string, day: string) => {
        const { id } = await transaction(async (db) =>
          db.one<{ id: string }>(
            "insert into mission_comments(mission_date,author_id,passage,body) values($1,$2,'창세기','집계 테스트') returning id",
            [day, (await authenticate(db, session)).id],
          ),
        );
        return () => change(session, { type: "removeComment", id });
      };
      const remove = [
        await add(plain, jan),
        await add(plain, jan),
        await add(plain, feb),
        await add(plain, "2027-01-02"),
        await add(other, feb),
      ];
      const report = async (session: string, year: number) => {
        const result = (await execute(
          {
            action: "state",
            session,
            query: "screen=comment-stats&year=" + year,
          },
          null,
        )) as typeof before;
        return result.commentStats.sort((a, b) => a.id.localeCompare(b.id));
      };
      const rows = await report(editor, y);
      assert.deepEqual(await report(admin, y), rows);
      assert.deepEqual(rows.find((m) => m.id === member)?.months, {
        "1": 2,
        "2": 1,
      });
      assert.equal(rows.find((m) => m.id === member)?.total, 4);
      assert.equal(
        rows.reduce((n, m) => n + m.total, 0),
        5,
      );
      assert.deepEqual(
        (await report(other, 2027)).find((m) => m.id === member)?.months,
        { "1": 1 },
      );
      assert.equal(
        rows
          .filter((m) => m.department_id === before.me.department_id)
          .reduce((n, m) => n + m.total, 0),
        4,
      );
      assert.equal(
        balance((await get(plain)).wallet),
        balance(past.wallet) + 4,
      );
      for (const cleanup of remove) await cleanup();
      assert.deepEqual((await get(plain)).wallet, past.wallet);
      assert.ok((await report(editor, y)).every((m) => !m.total));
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
        assert.ok(masked.entries.every((e) => e.reflection === null));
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
  await t.test(
    "당일 댓글과 읽기로 구매 후 댓글 삭제와 읽기 차감을 각각 회수한다",
    async () => {
      const user = await sign("박지민");
      const data = await get(user);
      assert.equal(balance(data.wallet), 0);
      const day = today();
      const sheet = data.sheets[0].id;
      await change(admin, {
        type: "plan",
        year,
        department: data.me.department_id,
        version: data.plan?.version ?? null,
        title: "오늘의 계획",
        days: { ...data.plan?.days, [day]: [{ book: 1, start: 1, end: 2 }] },
      });
      const version = (await get(user)).plan!.version;
      const { id } = await change(user, {
        type: "addComment",
        day,
        version,
        body: "감사합니다",
      });
      await change(user, { ...read, sheet, chapters: [1] });
      assert.equal(balance((await get(user)).wallet), 2);
      const wear = {
        ...buy,
        expectedCost: 2,
        look: { ...initialLook, prop: "wheat" },
      };
      await change(user, wear);
      assert.equal(balance((await get(user)).wallet), 0);
      const deletion = randomUUID();
      for (let i = 0; i < 2; i++)
        await change(user, { type: "removeComment", id }, undefined, deletion);
      const afterComment = await get(user);
      assert.equal(balance(afterComment.wallet), 1);
      assert.deepEqual(afterComment.wallet.owned, []);
      assert.equal(afterComment.wallet.look?.prop, "none");
      assert.equal(
        afterComment.logs.filter((l) => l.action === "아바타 회수").length,
        1,
      );
      const deduction = randomUUID();
      for (let i = 0; i < 2; i++)
        await change(
          user,
          { ...minus(sheet, 1, 1), member: data.me.id },
          undefined,
          deduction,
        );
      const over = (await get(user)).wallet;
      assert.equal(balance(over), 0);
      assert.deepEqual(over.owned, []);
      await assert.rejects(
        change(user, { ...buy, version: over.version }),
        denies(409),
      );
      await assert.rejects(
        change(user, { ...wear, version: over.version, expectedCost: 0 }),
        denies(409),
      );
      await change(user, { ...read, sheet });
      await change(user, { ...wear, version: over.version });
      assert.deepEqual((await get(user)).wallet.owned, ["wheat"]);
      assert.equal(balance((await get(user)).wallet), 0);
    },
  );
  await t.test(
    "랜덤 5P 결제는 동시 요청과 재시도에 안전하며, 결과 저장과 읽기 정산을 분리한다",
    async () => {
      const user = await sign("박지민");
      const initial = await get(user);
      const sheet = initial.sheets[0].id;
      const roll = {
        type: "randomAvatar",
        expectedCost: 5,
        version: initial.wallet.version,
      };
      const earn = (chapters: number[]) =>
        change(user, { ...read, sheet, chapters });
      const deduct = (chapter: number) =>
        change(user, { ...minus(sheet, 1, chapter), member: initial.me.id });
      assert.deepEqual(initial.wallet.owned, ["wheat"]);
      assert.equal(balance(initial.wallet), 0);
      for (const invalid of [
        { expectedCost: 0 },
        { member },
        { expectedCost: 4 },
        { preview: initialLook },
      ]) {
        assert.equal(
          input.safeParse({
            command: { ...roll, ...invalid },
            requestId: randomUUID(),
          }).success,
          false,
        );
      }
      await earn([3, 4, 5, 6]);
      await assert.rejects(change(user, roll), denies(409));
      assert.equal((await get(user)).wallet.randomSpent, 0);
      await earn([7]);
      await assert.rejects(
        change(user, { ...roll, version: randomUUID() }),
        denies(409),
      );
      const key = randomUUID();
      const [a, b] = await Promise.all([
        change(user, roll, undefined, key),
        change(user, roll, undefined, key),
      ]);
      assert.deepEqual(a, b);
      assert.ok(a.preview);
      assert.deepEqual(purchases(a.preview, initial.wallet.owned), []);
      const paid = await get(user);
      assert.deepEqual(paid.wallet.look, initial.wallet.look);
      assert.equal(paid.wallet.randomSpent, 5);
      assert.equal(balance(paid.wallet), 0);
      assert.equal(
        paid.logs.filter((l) => l.action === "아바타 랜덤").length,
        1,
      );
      await earn([8, 9, 10, 11, 12]);
      const attempts = await Promise.allSettled([
        change(user, roll),
        change(user, roll),
      ]);
      assert.equal(attempts.filter((t) => t.status === "fulfilled").length, 1);
      await change(user, {
        ...buy,
        version: roll.version,
        look: a.preview,
        expectedCost: 0,
      });
      const saved = await get(user);
      assert.deepEqual(saved.wallet.look, a.preview);
      assert.equal(saved.wallet.randomSpent, 10);
      assert.equal(balance(saved.wallet), 0);
      await deduct(12);
      const recovered = await get(user);
      assert.deepEqual(recovered.wallet.owned, []);
      assert.equal(balance(recovered.wallet), 1);
      await deduct(11);
      await deduct(10);
      const pending = await get(user);
      assert.equal(balance(pending.wallet), 0);
      assert.equal(netPoints(pending.wallet), -1);
      assert.equal(pending.wallet.randomSpent, 10);
      assert.equal(
        pending.logs.filter((l) => l.action === "아바타 회수").length,
        2,
      );
      await earn([10, 11]);
      assert.equal(balance((await get(user)).wallet), 1);
    },
  );
  await t.test(
    "머리와 표정을 포함한 다섯 가지를 일괄 구매하고 회수한 뒤에는 재구매가 필요하다",
    async () => {
      const user = await sign("박지민"),
        initial = await get(user),
        sheet = initial.sheets[0].id;
      const look = {
        ...initialLook,
        outfit: "berry",
        prop: "posy",
        background: 14,
        hair: 8,
        expression: 5,
        glasses: true,
      };
      const cart = {
        ...buy,
        version: initial.wallet.version,
        expectedCost: 19,
        look,
      };
      await assert.rejects(change(user, cart), denies(409));
      await change(user, {
        type: "readingBatch",
        member: initial.me.id,
        year,
        sheets: [
          {
            id: sheet,
            additions: [{ book: 5, chapters: { "2": 19 }, date: today() }],
            decrements: [],
          },
        ],
      });
      await assert.rejects(
        change(user, { ...cart, expectedCost: 10 }),
        denies(409),
      );
      await change(user, cart);
      const paid = await get(user);
      assert.deepEqual(paid.me.avatar, look);
      assert.deepEqual(paid.wallet.owned, [
        "berry",
        "blossom",
        "face-5",
        "hair-8",
        "posy",
      ]);
      assert.equal(paid.wallet.spent, 19);
      await change(user, {
        ...cart,
        version: paid.wallet.version,
        expectedCost: 0,
      });
      await change(user, {
        ...minus(sheet, 5, 2, 19, 19),
        member: initial.me.id,
      });
      const after = await get(user);
      assert.equal(after.wallet.spent, 0);
      assert.deepEqual(after.wallet.owned, []);
      assert.deepEqual(after.me.avatar, { ...initialLook, glasses: true });
      await assert.rejects(
        change(user, {
          ...cart,
          expectedCost: 0,
          version: after.wallet.version,
        }),
        denies(409),
      );
    },
  );
  await t.test(
    "차감 후 잔액이 음수이면 유료 아이템만 필요한 만큼 회수하며, 재시도·대리 차감·재구매도 일관된다",
    async () => {
      const user = await sign("박지훈2", "changed1234");
      const state = await get(user),
        sheet = state.sheets[0].id,
        member = state.me.id;
      const add = {
        type: "readingBatch",
        member,
        year,
        sheets: [
          {
            id: sheet,
            additions: [{ book: 1, chapters: { "1": 30 }, date: today() }],
            decrements: [],
          },
        ],
      };
      const subtract = (before: number, times: number) => ({
        ...minus(sheet, 1, 1, before, times),
        member,
      });
      const outfit = {
        ...initialLook,
        outfit: "daniel",
        prop: "grapes",
        background: 11,
        glasses: true,
        hair: 2,
      };
      const avatar = { ...buy, visible: false, look: outfit, expectedCost: 26 };
      await change(user, add);
      await assert.rejects(
        change(user, { ...avatar, expectedCost: 11 }),
        denies(409),
      );
      await change(user, avatar);
      const bought = (await get(user)).wallet;
      assert.equal(balance(bought), 4);
      assert.deepEqual(bought.owned, ["bethlehem", "daniel", "grapes"]);
      await change(user, subtract(30, 4));
      assert.deepEqual((await get(user)).wallet.owned, bought.owned);
      // One net point lost, so even the least expensive purchase is sufficient.
      const key = randomUUID(),
        cmd = subtract(26, 1);
      const one = await change(user, cmd, undefined, key);
      assert.deepEqual(await change(user, cmd, undefined, key), one);
      const partial = (await get(user)).wallet;
      assert.equal(partial.owned.length, 2);
      assert.equal(partial.look?.glasses, true);
      assert.equal(partial.visible, false);
      assert.ok(balance(partial) >= 0);
      assert.notEqual(partial.version, bought.version);
      await assert.rejects(
        change(user, { ...avatar, version: bought.version, expectedCost: 0 }),
        denies(409),
      );
      await change(admin, subtract(25, 25), "잘못 체크한 장 정정");
      const end = await get(user);
      assert.deepEqual(end.wallet.owned, []);
      assert.equal(end.wallet.spent, 0);
      assert.equal(balance(end.wallet), 0);
      assert.deepEqual(end.wallet.look, {
        ...initialLook,
        glasses: true,
        hair: 2,
      });
      assert.equal(end.me.avatar, null);
      assert.equal(
        end.logs.filter((l) => l.action === "아바타 회수").length,
        2,
      );
      assert.deepEqual((await get(admin)).wallet.owned, []);
      await change(user, add);
      await change(user, { ...avatar, version: end.wallet.version });
      const repurchased = (await get(user)).wallet;
      assert.deepEqual(repurchased.owned, bought.owned);
      // A mixed batch keeps its earnings. A concurrent purchase and reversal cannot leave debt.
      const mixed = subtract(30, 10);
      await change(user, {
        ...mixed,
        sheets: [
          {
            ...mixed.sheets[0],
            additions: [{ book: 1, chapters: { "2": 10 }, date: today() }],
          },
        ],
      });
      assert.deepEqual((await get(user)).wallet.owned, bought.owned);
      const concurrent = await Promise.allSettled([
        change(user, subtract(20, 20)),
        change(user, {
          ...avatar,
          version: repurchased.version,
          expectedCost: 4,
          look: { ...outfit, background: 8 },
        }),
      ]);
      assert.equal(concurrent[0].status, "fulfilled");
      const final = (await get(user)).wallet;
      assert.ok(balance(final) >= 0);
      assert.equal(purchases(final.look!, final.owned).length, 0);
    },
  );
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
  await t.test("한 요청으로 66권 1,189장을 66개 범위로 저장한다", async () => {
    const sheet = (await get(other)).sheets[0].id;
    const reading = {
      type: "readBatch",
      sheet,
      date: today(),
      selections: books.map((b) => ({
        book: b.id,
        chapters: Array.from({ length: b.size }, (_, i) => i + 1),
      })),
    };
    assert.deepEqual(await change(other, reading), { added: 1189 });
    const saved = await get(other, "sheet=" + sheet);
    assert.equal(saved.sheet?.rounds, 1);
    const physical = await transaction(
      (db) =>
        db.one(
          "select count(*)::int as rows from reading_events where sheet_id=$1 and mutation_id=$2 and reflection is null",
          [sheet, saved.logs[0].detail.mutationId],
        ),
      true,
    );
    assert.equal(physical.rows, 66);
    assert.equal(saved.logs.filter((l) => l.reflection).length, 0);
  });
  await t.test(
    "전체 기간 적립과 구매 가격, 재시도와 중복 구매, 프로필 공개 범위",
    async () => {
      const initial = await get(other);
      assert.ok(initial.wallet.chapters >= 1189);
      assert.equal(initial.wallet.spent, 0);
      await assert.rejects(
        change(other, { ...buy, expectedCost: 0 }),
        denies(409),
      );
      const req = randomUUID();
      for (let i = 0; i < 2; i++)
        assert.deepEqual(await change(other, buy, undefined, req), {
          spent: 17,
        });
      const saved = await get(other);
      assert.equal(balance(saved.wallet), balance(initial.wallet) - 17);
      assert.deepEqual(saved.wallet.owned, ["david", "lamb"]);
      assert.deepEqual(saved.me.avatar, buy.look);
      assert.equal((await get(other, "year=2027")).wallet.spent, 17);
      const proxy = await get(admin, "member=" + initial.me.id);
      assert.deepEqual(proxy.owner.avatar, buy.look);
      assert.deepEqual(proxy.wallet, (await get(admin)).wallet);
      await assert.rejects(change(other, buy), denies(409));
      const swap = {
        ...buy,
        version: saved.wallet.version,
        expectedCost: 12,
        look: { ...buy.look, outfit: "esther" },
      };
      const both = await Promise.allSettled([
        change(other, swap),
        change(other, swap),
      ]);
      assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
      const later = await get(other);
      assert.equal(later.wallet.spent, 29);
      assert.deepEqual(
        await change(other, {
          ...buy,
          expectedCost: 0,
          visible: false,
          version: later.wallet.version,
        }),
        { spent: 0 },
      );
      const hidden = await get(other);
      assert.equal(hidden.wallet.spent, 29);
      assert.deepEqual(hidden.wallet.look, buy.look);
      assert.equal(hidden.me.avatar, null);
      assert.equal(
        (await get(admin, "member=" + initial.me.id)).owner.avatar,
        null,
      );
    },
  );
  await t.test(
    "슈퍼 관리자만 날짜를 일괄 삭제하고, 부서와 공통 계획·댓글·이력은 분리된다",
    async () => {
      const regular = await sign("정하늘");
      const who = (await get(regular)).me;
      const owner = (await get(admin)).me;
      assert.equal(owner.super_admin, true);
      const promote = {
        type: "editMember",
        id: who.id,
        name: who.name,
        login: who.login_name,
        department: who.department_id,
        active: true,
        editor: who.editor,
        admin: true,
      };
      await change(admin, promote);
      assert.equal((await get(regular)).me.admin, true);
      assert.equal((await get(regular)).me.super_admin, false);
      await assert.rejects(
        change(regular, {
          type: "reset",
          id: owner.id,
          password: "anotherPass123",
        }),
        denies(403),
      );
      await assert.rejects(
        change(regular, { ...promote, id: owner.id, admin: false }),
        denies(403),
      );
      await assert.rejects(
        change(admin, { ...promote, id: owner.id, admin: false }),
        denies(409),
      );
      const y = year + 5,
        jan = y + "-01-31",
        feb = y + "-02-01",
        last = y + "-02-02";
      const range = [{ book: 1, start: 1, end: 3 }];
      const season = { type: "year", year: y, closed: false };
      await change(admin, season);
      const plan = {
        type: "plan",
        department: null,
        year: y,
        title: "날짜별 테스트",
        days: { [jan]: range, [feb]: range, [last]: range },
        version: null,
      };
      await change(regular, plan);
      const state = () => get(plain, "year=" + y);
      const shared = (await state()).plan!;
      const { id } = await change(plain, {
        type: "addComment",
        version: shared.version,
        day: jan,
        body: "보존할 댓글",
      });
      const wallet = (await state()).wallet;
      const history = (await get(plain)).entries;
      assert.ok(history.length);
      const remove = {
        type: "deletePlanDays",
        department: before.me.department_id,
        year: y,
        version: shared.version,
        dates: [jan, feb],
      };
      for (const dates of [[], [jan, jan], [jan, y + "-02-30"]])
        assert.equal(
          input.safeParse({
            command: { ...remove, dates },
            requestId: randomUUID(),
          }).success,
          false,
        );
      for (const token of [plain, regular])
        await assert.rejects(change(token, remove), denies(403));
      await assert.rejects(
        change(regular, { ...remove, department: null }),
        denies(403),
      );
      await assert.rejects(
        change(regular, {
          ...plan,
          version: shared.version,
          days: { [last]: range },
        }),
        denies(403),
      );
      for (const missing of [y + "-05-01", year + "-01-01"])
        await assert.rejects(
          change(admin, { ...remove, dates: [jan, missing] }),
          denies(409),
        );
      assert.deepEqual((await state()).plan, shared);
      const requestId = randomUUID();
      for (let i = 0; i < 2; i++)
        await change(admin, remove, undefined, requestId);
      await assert.rejects(change(admin, remove), denies(409));
      const custom = (await state()).plan!;
      assert.deepEqual(custom.days, { [last]: range });
      assert.equal(custom.department_id, remove.department);
      assert.deepEqual((await get(other, "year=" + y)).plan, shared);
      const mission = await transaction(
        async (db) =>
          dashboard(
            db,
            await authenticate(db, plain),
            new URLSearchParams({ day: jan }),
            "mission",
          ),
        true,
      );
      assert.equal(mission.comments[0].id, id);
      assert.equal(mission.commentCounts[jan], 1);
      assert.deepEqual(mission.wallet, wallet);
      assert.deepEqual((await get(plain)).entries, history);
      const restore = {
        type: "inheritPlan",
        department: remove.department,
        year: y,
        version: custom.version,
      };
      await assert.rejects(change(regular, restore), denies(403));
      await change(admin, {
        ...remove,
        dates: [last],
        version: custom.version,
      });
      const empty = (await state()).plan!;
      assert.deepEqual(empty.days, {});
      await change(admin, { ...restore, version: empty.version });
      assert.deepEqual((await state()).plan, shared);
      const common = { ...remove, department: null };
      await change(admin, { ...season, closed: true }, "마감");
      await assert.rejects(change(admin, common), denies(409));
      await change(admin, season, "재개");
      await change(admin, common);
      assert.deepEqual((await state()).plan!.days, { [last]: range });
      assert.deepEqual((await get(other, "year=" + y)).plan!.days, {
        [last]: range,
      });
      const log = await transaction(
        (db) =>
          db.all(
            "select detail->'deletedDates' as dates from audit_logs where action='계획 날짜 삭제' and department_id=$1",
            [remove.department],
          ),
        true,
      );
      assert.equal(log.length, 2);
      assert.ok(
        log.some(
          (row) => JSON.stringify(row.dates) === JSON.stringify(remove.dates),
        ),
      );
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
