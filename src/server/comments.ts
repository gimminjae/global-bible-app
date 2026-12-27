import { z } from "zod";
import { REFLECTION_LIMIT, type Member } from "../domain/common";
import { passageText, type Passage } from "../domain/plan";
import { check, type Db } from "./db";

const missionDate = z.iso
  .date()
  .refine((d) => +d.slice(0, 4) >= 2000 && +d.slice(0, 4) <= 2100);
export const addComment = z
  .object({
    type: z.literal("addComment"),
    day: missionDate,
    version: z.uuid(),
    body: z.string().trim().min(1).max(REFLECTION_LIMIT),
  })
  .strict();
export const removeComment = z
  .object({
    type: z.literal("removeComment"),
    id: z.uuid(),
  })
  .strict();

export async function changeComment(
  db: Db,
  me: Member,
  c: z.infer<typeof addComment> | z.infer<typeof removeComment>,
) {
  if (c.type === "removeComment") {
    const removed = await db.first(
      "delete from mission_comments where id=$1 and author_id=$2 returning id",
      [c.id, me.id],
    );
    check(removed, "내가 쓴 댓글만 삭제할 수 있습니다.");
    return { id: c.id };
  }
  // Plan version changes when any day is edited. Do not attach a stale draft to a new passage.
  const plan = await db.first<{
    version: string;
    closed: boolean;
    ranges: Passage[] | null;
  }>(
    `select p.version,r.closed,p.days -> $3::text as ranges
     from reading_plans p join reading_years r on p.year=r.year
     where p.year=$1 and (p.department_id=$2 or p.department_id is null)
     order by p.department_id nulls last limit 1`,
    [Number(c.day.slice(0, 4)), me.department_id, c.day],
  );
  check(plan?.ranges?.length, "해당 날짜에 등록된 미션이 없습니다.", 400);
  check(!plan.closed, "마감된 연도입니다.", 409);
  check(
    plan.version === c.version,
    "읽기 계획이 바뀌었습니다. 본문을 다시 확인해 주세요.",
    409,
  );
  // Use the database clock at the write itself. A form opened before midnight
  // may arrive after the cutoff, even inside a transaction that began earlier.
  const inserted = await db.first<{ id: string }>(
    `insert into mission_comments(mission_date,author_id,passage,body)
     select $1::date,$2::uuid,$3,$4
     where $1::date >= (clock_timestamp() at time zone 'Asia/Seoul')::date
     returning id`,
    [c.day, me.id, passageText(plan.ranges), c.body],
  );
  check(
    inserted,
    "미션 날짜가 지나 댓글 등록이 마감되었습니다. (한국 시간 기준)",
    409,
  );
  return inserted;
}
