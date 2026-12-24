import { z } from "zod";
import { Db, check, digest, normalize, passwordHash } from "./db";
import { planCommand, resetPlan, updatePlan } from "./plans";
import { allowWrite } from "./auth";
import { applyReadingBatch } from "./reading-batch";
import { books, type Member, REFLECTION_LIMIT, today } from "../domain/common";
const id = z.uuid(),
  name = z.string().trim().min(1).max(60).transform(normalize),
  year = z.int().min(2000).max(2100);
const password = z.string().min(8).max(128);
const date = z.iso.date().refine((d) => d <= today());
const reflection = z.string().trim().max(REFLECTION_LIMIT).optional();
const bookSelection = z.object({
  book: z.int().min(1).max(books.length),
  chapters: z.array(z.int().positive()).min(1).max(150),
  reflection,
});
const readingBatch = z
  .object({
    type: z.literal("readingBatch"),
    member: id,
    year,
    sheets: z
      .array(
        z
          .object({
            id,
            settings: z
              .object({
                name,
                archived: z.boolean(),
                // null denotes a new sheet with a client-generated UUID.
                before: z
                  .object({ name: z.string(), archived: z.boolean() })
                  .nullable(),
              })
              .optional(),
            additions: z.array(bookSelection.extend({ date })).max(5000),
            changes: z
              .array(
                z.discriminatedUnion("type", [
                  z
                    .object({
                      type: z.literal("correct"),
                      entry: id,
                      date,
                      reflection,
                    })
                    .strict(),
                  z.object({ type: z.literal("void"), entry: id }).strict(),
                ]),
              )
              .max(5000),
          })
          .strict()
          .refine(
            (s) => !!s.settings || s.additions.length + s.changes.length > 0,
          ),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type ReadingBatch = z.infer<typeof readingBatch>;
const details = { name, color: z.string().regex(/^#[0-9A-Fa-f]{6}$/) };
const profile = { name, login: name, department: id.nullable() };
const command = z.discriminatedUnion("type", [
  readingBatch,
  planCommand,
  resetPlan,
  z.object({ type: z.literal("sheet"), member: id, year, name }),
  z.object({
    type: z.literal("editSheet"),
    sheet: id,
    name,
    archived: z.boolean(),
  }),
  z.object({
    type: z.literal("read"),
    sheet: id,
    book: bookSelection.shape.book,
    chapters: bookSelection.shape.chapters,
    date,
    reflection,
  }),
  z.object({
    type: z.literal("readBatch"),
    sheet: id,
    date,
    selections: z.array(bookSelection).min(1).max(books.length),
  }),
  z.object({ type: z.literal("void"), entry: id }),
  z.object({ type: z.literal("correct"), entry: id, date, reflection }),
  z.object({
    type: z.literal("department"),
    id: id.optional(),
    ...details,
    active: z.boolean(),
  }),
  z.object({ type: z.literal("createMember"), ...profile, password }),
  z.object({
    type: z.literal("editMember"),
    ...profile,
    id,
    active: z.boolean(),
    editor: z.boolean(),
    admin: z.boolean(),
  }),
  z.object({ type: z.literal("reset"), id, password }),
  z.object({ type: z.literal("year"), year, closed: z.boolean() }),
  z.object({
    type: z.literal("participation"),
    id,
    year,
    department: id.nullable(),
    included: z.boolean(),
  }),
]);
export const input = z.object({
  requestId: id,
  reason: z.string().trim().max(300).optional(),
  command,
});
type Body = z.infer<typeof input>;
export async function audit(
  db: Db,
  me: Member,
  action: string,
  detail: object,
  reason?: string,
  target?: string | null,
  dept?: string | null,
) {
  await db.all(
    "insert into audit_logs(actor,target,department_id,action,reason,detail) values($1,$2,$3,$4,$5,$6)",
    [me.id, target, dept, action, reason, detail],
  );
}
async function enroll(db: Db, member: string | null, y: number | null) {
  await db.all(
    `with enrolled as (
 insert into member_reading_years(member_id,year,ranking_department_id)
 select m.id,y.year,m.department_id from members m cross join reading_years y
 where m.active and not y.closed and ($1::uuid is null or m.id=$1) and ($2::int is null or y.year=$2)
 on conflict do nothing returning member_id,year)
 insert into reading_sheets(member_id,year,name) select member_id,year,'성경 일독' from enrolled`,
    [member, y],
  );
}
const reasonRequired = (reason?: string) =>
  check(reason, "변경 사유를 입력해 주세요.", 400);
async function handle(
  db: Db,
  me: Member,
  { command: c, reason }: Body,
  mid: string,
) {
  if (c.type === "readingBatch")
    return applyReadingBatch(db, me, c, mid, reason);
  const log = (
    action: string,
    detail: object,
    target?: string | null,
    dept?: string | null,
  ) => audit(db, me, action, detail, reason, target, dept);
  if (c.type === "plan" || c.type === "inheritPlan") {
    const details = await updatePlan(db, me, c);
    await log(
      c.type === "plan" ? "계획 저장" : "공통 계획 적용",
      details,
      null,
      c.department,
    );
    return {};
  }
  if (c.type === "department") {
    check(me.admin);
    const before = c.id
      ? await db.one<{ name: string; color: string; active: boolean }>(
          "select name,color,active from departments where id=$1",
          [c.id],
        )
      : null;
    if (c.id && !c.active) {
      check(
        !(await db.first(
          "select 1 from members where department_id=$1 and active",
          [c.id],
        )),
        "현재 소속 회원을 다른 부서로 옮긴 후 보관하세요.",
        409,
      );
    }
    const dep = await db.one<{ id: string }>(
      c.id
        ? "update departments set name=$1,color=$2,active=$3 where id=$4 returning id"
        : "insert into departments(name,color,active) values($1,$2,$3) returning id",
      c.id ? [c.name, c.color, c.active, c.id] : [c.name, c.color, c.active],
    );
    await log(
      before ? "부서 수정" : "부서 생성",
      { before, after: c },
      null,
      dep.id,
    );
    return dep;
  }
  if (
    c.type === "createMember" ||
    c.type === "editMember" ||
    c.type === "reset" ||
    c.type === "year" ||
    c.type === "participation"
  ) {
    check(me.admin);
    if (c.type === "year") {
      const before = await db.first(
        "select closed from reading_years where year=$1",
        [c.year],
      );
      check(before || !c.closed, "먼저 연도를 개설해 주세요.", 400);
      if (before && before.closed !== c.closed) reasonRequired(reason);
      await db.all(
        "insert into reading_years(year,closed) values($1,$2) on conflict(year) do update set closed=$2,changed_at=now()",
        [c.year, c.closed],
      );
      if (!c.closed) await enroll(db, null, c.year);
      await log(c.closed ? "연도 마감" : "연도 개설", {
        year: c.year,
        before,
        closed: c.closed,
      });
      return { year: c.year };
    }
    if (c.type === "participation") {
      reasonRequired(reason);
      const before = await db.one(
        "select included,ranking_department_id from member_reading_years where member_id=$1 and year=$2",
        [c.id, c.year],
      );
      await db.all(
        "update member_reading_years set included=$1,ranking_department_id=$2,exclusion_reason=$3 where member_id=$4 and year=$5",
        [c.included, c.department, c.included ? null : reason, c.id, c.year],
      );
      await log("연간 집계 변경", { before, after: c }, c.id, c.department);
      return {};
    }
    if (c.type === "reset") {
      check(c.id !== me.id, "본인 비밀번호는 내 정보에서 변경하세요.", 400);
      await db.one(
        "update members set password_hash=$1,must_change=true where id=$2 returning id",
        [await passwordHash(c.password), c.id],
      );
      await db.all("delete from sessions where member_id=$1", [c.id]);
      await log("비밀번호 초기화", {}, c.id);
      return {};
    }
    if (c.department)
      await db.one("select id from departments where id=$1 and active", [
        c.department,
      ]);
    if (c.type === "createMember") {
      const user = await db.one<{ id: string }>(
        "insert into members(name,login_name,department_id,password_hash) values($1,$2,$3,$4) returning id",
        [c.name, c.login, c.department, await passwordHash(c.password)],
      );
      await enroll(db, user.id, null);
      await log("회원 등록", { name: c.name }, user.id, c.department);
      return user;
    }
    const before = await db.one<{
      admin: boolean;
      department_id: string | null;
      active: boolean;
    }>(
      `select m.name,m.login_name,m.department_id,m.active,m.admin,exists(select 1 from department_editors where member_id=m.id) editor from members m where id=$1`,
      [c.id],
    );
    if (before.admin && before.active && (!c.admin || !c.active))
      check(
        await db.first(
          "select id from members where admin and active and id<>$1",
          [c.id],
        ),
        "마지막 관리자는 해제할 수 없습니다.",
        409,
      );
    await db.all("delete from department_editors where member_id=$1", [c.id]);
    await db.all(
      "update members set name=$1,login_name=$2,department_id=$3,active=$4,admin=$5 where id=$6",
      [c.name, c.login, c.department, c.active, c.admin, c.id],
    );
    if (before.department_id !== c.department)
      await db.all(
        "update member_reading_years set ranking_department_id=$1 where member_id=$2 and year >= extract(year from now() at time zone 'Asia/Seoul') and year in (select year from reading_years where not closed)",
        [c.department, c.id],
      );
    if (
      c.editor &&
      c.active &&
      c.department &&
      before.department_id === c.department
    )
      await db.all("insert into department_editors values($1,$2,$3)", [
        c.department,
        c.id,
        me.id,
      ]);
    if (!c.active)
      await db.all("delete from sessions where member_id=$1", [c.id]);
    else if (!before.active) await enroll(db, c.id, null);
    await log(
      "회원 정보·권한 변경",
      {
        before,
        after: {
          ...c,
          editor: !!(
            c.editor &&
            c.department &&
            c.active &&
            before.department_id === c.department
          ),
        },
      },
      c.id,
      c.department,
    );
    return {};
  }
  const existing =
    "entry" in c
      ? await db.one<{
          sheet_id: string;
          date: string;
          book_id: number;
          chapter: number;
          reflection: string | null;
        }>(
          "select sheet_id,to_char(read_date,'YYYY-MM-DD') date,book_id,chapter,reflection from reading_events where id=$1 and voided_at is null for update",
          [c.entry],
        )
      : null;
  const sheet =
    c.type === "sheet"
      ? null
      : await db.one<{
          id: string;
          member_id: string;
          year: number;
          archived: boolean;
          name: string;
        }>(
          "select id,member_id,year,archived,name from reading_sheets where id=$1 for update",
          ["sheet" in c ? c.sheet : existing?.sheet_id],
        );
  const member = c.type === "sheet" ? c.member : sheet!.member_id;
  const y = c.type === "sheet" ? c.year : sheet!.year;
  const owner = await db.one<{
    id: string;
    department_id: string | null;
    closed: boolean;
  }>(
    `select m.id,m.department_id,r.closed from members m join member_reading_years p on p.member_id=m.id join reading_years r on p.year=r.year where m.id=$1 and p.year=$2`,
    [member, y],
  );
  allowWrite(me, owner);
  if (c.type === "correct" && c.reflection !== undefined)
    check(member === me.id, "묵상은 본인만 작성할 수 있습니다.");
  check(!owner.closed || me.admin, "마감된 연도입니다.");
  if (owner.closed || member !== me.id) reasonRequired(reason);
  const record = (action: string, info: object) =>
    log(
      action,
      { year: y, sheet: sheet?.name, ...info },
      member,
      owner.department_id,
    );
  if (c.type === "sheet") {
    const row = await db.one<{ id: string }>(
      "insert into reading_sheets(member_id,year,name) values($1,$2,$3) returning id",
      [member, y, c.name],
    );
    await record("읽기표 생성", { name: c.name, id: row.id });
    return row;
  }
  if (c.type === "editSheet") {
    await db.all("update reading_sheets set name=$1,archived=$2 where id=$3", [
      c.name,
      c.archived,
      c.sheet,
    ]);
    await record("읽기표 변경", { before: sheet, after: c });
    return {};
  }
  check(sheet && !sheet.archived, "보관한 읽기표를 먼저 복원하세요.", 409);
  if ("date" in c)
    check(
      c.date.startsWith(y + "-"),
      "읽기표와 같은 연도의 날짜를 선택하세요.",
      400,
    );
  if (c.type === "read" || c.type === "readBatch") {
    const selections = c.type === "read" ? [c] : c.selections;
    check(
      new Set(selections.map((s) => s.book)).size === selections.length,
      "같은 책은 한 번만 선택해 주세요.",
      400,
    );
    const groups = selections.map(({ book, chapters, reflection }) => {
      check(
        member === me.id || reflection === undefined,
        "묵상은 본인만 작성할 수 있습니다.",
      );
      const b = books[book - 1];
      check(
        chapters.every((n) => n <= b.size),
        "장 범위를 확인해 주세요.",
        400,
      );
      return {
        book,
        name: b.name,
        chapters: [...new Set(chapters)],
        reflection: reflection || null,
      };
    });
    // Expand once in Postgres. Each book gets its own audit row, without any private text.
    await db.all(
      `with selection as (
        select * from jsonb_to_recordset($1::jsonb) as b(book int, name text, chapters int[], reflection text)
      ), added as (
        insert into reading_events(sheet_id,year,book_id,chapter,read_date,recorded_by,mutation_id,item_index,reflection)
        select $2,$3,b.book,n,$4,$5,$6,row_number() over (order by b.book,n),b.reflection
        from selection b cross join lateral unnest(b.chapters) n
      )
      insert into audit_logs(actor,target,department_id,action,reason,detail)
      select $5,$7,$8,'읽기 추가',$9,$10::jsonb || jsonb_build_object('bookId',book,'book',name,'chapters',chapters)
      from selection`,
      [
        JSON.stringify(groups),
        sheet.id,
        y,
        c.date,
        me.id,
        mid,
        member,
        owner.department_id,
        reason,
        {
          year: y,
          sheet: sheet.name,
          sheetId: sheet.id,
          mutationId: mid,
          date: c.date,
        },
      ],
    );
    return { added: groups.reduce((sum, b) => sum + b.chapters.length, 0) };
  }
  check(existing);
  await db.all(
    "update reading_events set voided_at=now(),voided_by=$1,reflection=null where id=$2",
    [me.id, c.entry],
  );
  if (c.type === "correct")
    await db.all(
      "insert into reading_events(sheet_id,year,book_id,chapter,read_date,recorded_by,mutation_id,reflection) values($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        sheet.id,
        y,
        existing.book_id,
        existing.chapter,
        c.date,
        me.id,
        mid,
        c.reflection === undefined ? existing.reflection : c.reflection || null,
      ],
    );
  await record(c.type === "correct" ? "읽기 기록 수정" : "읽기 취소", {
    mutationId: mid,
    entry: c.entry,
    book: books[existing.book_id - 1].name,
    chapter: existing.chapter,
    before: existing.date,
    after: "date" in c ? c.date : null,
  });
  return {};
}
export async function mutate(db: Db, me: Member, body: Body) {
  const hash = digest(
    JSON.stringify(body, (k, value) => (k === "password" ? undefined : value)),
  );
  const params = [me.id, body.requestId, hash];
  const inserted = await db.first<{ id: string }>(
    "insert into mutation_requests(actor,request_id,payload_hash) values($1,$2,$3) on conflict do nothing returning id",
    params,
  );
  if (!inserted) {
    const prev = await db.one(
      "select payload_hash,result from mutation_requests where actor=$1 and request_id=$2",
      params.slice(0, 2),
    );
    check(prev.payload_hash === hash, "동일 요청의 내용이 달라졌습니다.", 409);
    return prev.result;
  }
  const result = await handle(db, me, body, inserted.id);
  await db.all("update mutation_requests set result=$1 where id=$2", [
    result,
    inserted.id,
  ]);
  return result;
}
