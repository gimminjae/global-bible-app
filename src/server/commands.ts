import {
  randomAvatar,
  rollAvatar,
  saveAvatar,
  updateAvatar,
  reconcileWallet,
} from "./avatar";
import { addComment, removeComment, changeComment } from "./comments";
import { z } from "zod";
import { Db, check, digest, normalize, passwordHash } from "./db";
import { planCommand, resetPlan, deletePlanDays, updatePlan } from "./plans";
import { allowWrite } from "./auth";
import { applyReadingBatch } from "./reading-batch";
import { books, type Member, today } from "../domain/common";
const id = z.uuid(),
  name = z.string().trim().min(1).max(60).transform(normalize),
  year = z.int().min(2000).max(2100);
const password = z.string().min(8).max(128);
const date = z.iso.date().refine((d) => d <= today());
const reflection = z.never().optional(); // Reject retired memo fields, including on older clients.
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
            additions: z
              .array(
                bookSelection
                  .extend({
                    date,
                    // Old clients send unique chapter numbers. Counted additions
                    // use a map so an older API rejects them instead of dropping repeats.
                    chapters: z.union([
                      bookSelection.shape.chapters,
                      z
                        .record(
                          z.string().regex(/^[1-9][0-9]{0,2}$/),
                          z.int().min(1).max(1000000),
                        )
                        .refine(
                          (c) =>
                            Object.keys(c).length > 0 &&
                            Object.keys(c).length <= 150,
                        ),
                    ]),
                  })
                  .strict(),
              )
              .max(5000),
            decrements: z
              .array(
                z
                  .object({
                    book: z.int().min(1).max(books.length),
                    chapter: z.int().positive(),
                    count: z.int().positive().max(1000000),
                    expected: z.int().positive(),
                  })
                  .strict(),
              )
              .max(1189)
              .default([]),
            // Only empty legacy change lists are compatible. History is read-only.
            changes: z.tuple([]).optional(),
          })
          .strict()
          .refine(
            (s) => !!s.settings || s.additions.length + s.decrements.length > 0,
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
  saveAvatar,
  randomAvatar,
  addComment,
  removeComment,
  planCommand,
  resetPlan,
  deletePlanDays,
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
  if (c.type === "randomAvatar") return rollAvatar(db, me.id, c);
  if (c.type === "saveAvatar") return updateAvatar(db, me.id, c);
  if (c.type === "addComment") return changeComment(db, me, c);
  if (c.type === "removeComment") {
    const result = await changeComment(db, me, c);
    return { ...result, ...(await reconcileWallet(db, me.id, me.id, mid)) };
  }
  if (c.type === "readingBatch") {
    const result = await applyReadingBatch(db, me, c, mid, reason);
    if (result.decremented <= result.added) return result;
    return { ...result, ...(await reconcileWallet(db, c.member, me.id, mid)) };
  }
  const log = (
    action: string,
    detail: object,
    target?: string | null,
    dept?: string | null,
  ) => audit(db, me, action, detail, reason, target, dept);
  if (
    c.type === "plan" ||
    c.type === "inheritPlan" ||
    c.type === "deletePlanDays"
  ) {
    const details = await updatePlan(db, me, c);
    await log(
      c.type === "deletePlanDays"
        ? "계획 날짜 삭제"
        : c.type === "plan"
          ? "계획 저장"
          : "공통 계획 적용",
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
    if (
      (c.type === "reset" || c.type === "editMember") &&
      (await db.first("select member_id from super_admins where member_id=$1", [
        c.id,
      ]))
    ) {
      check(
        me.super_admin,
        "슈퍼 관리자 계정은 슈퍼 관리자만 변경할 수 있습니다.",
      );
      if (c.type === "editMember")
        check(
          c.active && c.admin,
          "슈퍼 관리자 계정의 관리자 권한과 활성 상태를 유지해 주세요.",
          409,
        );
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
          [c.sheet],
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
  // Older clients can still submit a single book or a selection of books.
  const selections = c.type === "read" ? [c] : c.selections;
  const { added } = await applyReadingBatch(
    db,
    me,
    {
      type: "readingBatch",
      member,
      year: y,
      sheets: [
        {
          id: c.sheet,
          additions: selections.map(({ book, chapters }) => ({
            book,
            chapters,
            date: c.date,
          })),
          decrements: [],
        },
      ],
    },
    mid,
    reason,
  );
  return { added };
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
