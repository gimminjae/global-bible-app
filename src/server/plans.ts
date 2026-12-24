import { z } from "zod";
import { validDay } from "../domain/plan";
import type { Member } from "../domain/common";
import { check, type Db } from "./db";
import { canEdit } from "./auth";

const scope = {
  year: z.int().min(2000).max(2100),
  department: z.uuid().nullable(),
  version: z.uuid().nullable(),
};
export const planCommand = z
  .object({
    type: z.literal("plan"),
    ...scope,
    title: z.string().trim().min(1).max(60),
    days: z.record(
      z.iso.date(),
      z
        .array(
          z.object({
            book: z.int().min(1).max(66),
            start: z.int().positive(),
            end: z.int().positive(),
          }),
        )
        .min(1)
        .max(66)
        .refine(validDay),
    ),
  })
  .strict();
export const resetPlan = z
  .object({
    type: z.literal("inheritPlan"),
    ...scope,
    department: z.uuid(),
    version: z.uuid(),
  })
  .strict();

export async function updatePlan(
  db: Db,
  me: Member,
  c: z.infer<typeof planCommand> | z.infer<typeof resetPlan>,
) {
  check(canEdit(me, c.department));
  const season = await db.one<{ closed: boolean }>(
    "select closed from reading_years where year=$1 for update",
    [c.year],
  );
  check(!season.closed, "마감된 연도입니다.", 409);
  if (c.department)
    await db.one("select id from departments where id=$1 and active", [
      c.department,
    ]);
  const args = [c.year, c.department];
  const prior = await db.first<{
    version: string;
    department_id: string | null;
  }>(
    `select version,department_id from reading_plans where year=$1 and (department_id=$2 or department_id is null)
    order by department_id nulls last limit 1`,
    args,
  );
  check(
    (prior?.version ?? null) === c.version,
    "다른 사람이 계획을 변경했습니다. 새로고침 후 다시 확인해 주세요.",
    409,
  );
  if (c.type === "inheritPlan") {
    check(
      prior?.department_id === c.department,
      "이미 공통 계획을 사용 중입니다.",
      409,
    );
    await db.all(
      "delete from reading_plans where year=$1 and department_id=$2",
      args,
    );
  } else {
    const dates = Object.keys(c.days);
    check(
      dates.length > 0 && dates.every((d) => d.startsWith(c.year + "-")),
      "같은 연도에 하루 이상의 본문을 지정해 주세요.",
      400,
    );
    await db.all(
      `insert into reading_plans(year,department_id,title,days,updated_by) values($1,$2,$3,$4,$5)
      on conflict(year,department_id) do update set version=gen_random_uuid(),title=excluded.title,days=excluded.days,updated_by=excluded.updated_by,updated_at=now()`,
      [...args, c.title, c.days, me.id],
    );
  }
  return {
    year: c.year,
    days: c.type === "plan" ? Object.keys(c.days).length : 0,
    previous: c.version,
  };
}
