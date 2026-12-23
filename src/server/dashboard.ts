import { check, Db } from "./db";
import { allowOwner, memberFields, personFields } from "./auth";
import {
  type Dashboard,
  type Member,
  type Person,
  type Sheet,
  type Standing,
  type Entry,
  type Audit,
  type Department,
  type Stats,
  ranks,
  currentYear,
} from "../domain/common";
const stats = `count(*)::int as count,coalesce(sum(times),0)::int total,
 case when count(*)=1189 then min(times)::int else 0 end rounds,
 count(*) filter(where book_id<=39)::int ot`;
type Row = Person & Stats & { group_id: string | null; included: boolean };
export async function dashboard(
  db: Db,
  me: Member,
  query: URLSearchParams,
): Promise<Dashboard> {
  const years = await db.all<{ year: number; closed: boolean }>(
    "select year,closed from reading_years order by year desc",
  );
  const year =
    Number(query.get("year")) ||
    years.find((y) => y.year === currentYear())?.year ||
    years[0]?.year;
  check(
    years.some((y) => y.year === year),
    "개설된 연도가 아닙니다.",
    400,
  );
  const ownerId = query.get("member") || me.id;
  const owner = await db.one<Person>(
    `select ${personFields} from members m where m.id=$1`,
    [ownerId],
  );
  allowOwner(me, owner);
  const departments = await db.all<Department>(
    `select d.*,(select id from image_assets where department_id=d.id and status='ready') photo from departments d order by d.name`,
  );
  const results = await db.all<Row>(
    `with chapters as (
 select s.member_id,e.book_id,e.chapter,count(*) times from reading_sheets s join reading_events e on e.sheet_id=s.id
 where s.year=$1 and e.voided_at is null group by s.member_id,e.book_id,e.chapter
 ), totals as (select member_id,${stats} from chapters group by member_id)
 select ${personFields},p.included,p.ranking_department_id as group_id,coalesce(t.count,0) count,coalesce(t.total,0) total,
 coalesce(t.rounds,0) rounds,coalesce(t.ot,0) ot from member_reading_years p join members m on m.id=p.member_id
 left join totals t on t.member_id=m.id where p.year=$1 and (p.included or p.member_id=$2) order by m.id`,
    [year, ownerId],
  );
  const rows = results.filter((r) => r.included);
  const {
    count = 0,
    total = 0,
    ot = 0,
    rounds = 0,
  } = results.find((r) => r.id === ownerId) ?? {};
  const ownerStats = { count, total, ot, rounds };
  const members = me.admin
    ? await db.all<Dashboard["members"][number]>(
        `select ${memberFields},p.included,p.ranking_department_id group_id from members m left join member_reading_years p on p.member_id=m.id and year=$1 order by name,login_name`,
        [year],
      )
    : [];
  const roster = me.admin
    ? members
    : me.editor
      ? await db.all<Person>(
          `select ${personFields} from members m where m.department_id=$1 and m.active order by name`,
          [me.department_id],
        )
      : [];
  const positions = new Map<string, number>();
  const teams = ranks(
    departments
      .map((d) => {
        const people = rows.filter((p) => p.group_id === d.id);
        ranks(
          people,
          (p) => p.count,
          (p) => p.name,
        ).forEach((p) => positions.set(p.id, p.rank));
        return {
          ...d,
          count: people.reduce((s, p) => s + p.count, 0),
          size: people.length,
          total: people.reduce((s, p) => s + p.total, 0),
          participants: people.filter((p) => p.count > 0).length,
          finished: people.filter((p) => p.count === 1189).length,
        };
      })
      .filter((d) => d.size > 0),
    (d) => d.count / d.size,
    (d) => d.name,
  );
  const standings: Standing[] = ranks(
    rows,
    (p) => p.count,
    (p) => p.name,
  ).map((p) => ({ ...p, within: positions.get(p.id) ?? 0 }));
  const sheets = await db.all<Sheet>(
    `select s.id,s.member_id,s.name,s.year,s.archived,t.* from reading_sheets s cross join lateral
 (select ${stats} from (select book_id,chapter,count(*) times from reading_events where sheet_id=s.id and voided_at is null group by book_id,chapter) c) t
 where s.member_id=$1 and s.year=$2 order by s.archived,s.created_at`,
    [ownerId, year],
  );
  const sheetId = query.get("sheet");
  const sheet = sheetId ? (sheets.find((s) => s.id === sheetId) ?? null) : null;
  check(!sheetId || sheet, "이 읽기표에 접근할 수 없습니다.");
  const counts: Record<string, number> = {};
  if (sheet)
    for (const row of await db.all<{ key: string; times: number }>(
      "select book_id||'-'||chapter as key,count(*)::int times from reading_events where sheet_id=$1 and voided_at is null group by book_id,chapter",
      [sheet.id],
    ))
      counts[row.key] = row.times;
  const entries = await db.all<Entry>(
    `select e.id,e.sheet_id,s.name sheet_name,e.book_id,e.chapter,to_char(read_date,'YYYY-MM-DD') date,m.name as by,
 case when s.member_id=$7 then e.reflection end as reflection
 from reading_events e join reading_sheets s on s.id=e.sheet_id join members m on m.id=e.recorded_by
 where s.member_id=$1 and s.year=$2 and e.voided_at is null and ($3::uuid is null or e.sheet_id=$3)
 and ($4::int is null or (e.book_id=$4 and e.chapter=$5)) order by e.read_date desc,e.created_at desc,e.id limit 51 offset $6`,
    [
      ownerId,
      year,
      sheetId,
      query.has("chapter") ? query.get("book") : null,
      query.get("chapter"),
      Math.max(0, Number(query.get("page")) || 0) * 50,
      me.id,
    ],
  );
  // A mixed batch can include the same book on several sheets and individual corrections.
  // Old logs have no item range and retain the previous book filter.
  const logs = await db.all<Audit>(
    `select l.id,m.name actor,coalesce(t.name,d.name,'청년회') target,l.reason,l.action,l.detail,
 case when l.target=$7 and not $2 and l.detail ? 'mutationId' then
   (select e.reflection from reading_events e
    where e.mutation_id=(l.detail->>'mutationId')::uuid and e.voided_at is null
      and e.item_index between coalesce((l.detail->>'firstItem')::int,0)
        and coalesce((l.detail->>'lastItem')::int,2147483647)
      and (not (l.detail ? 'bookId') or e.book_id=(l.detail->>'bookId')::int)
    order by e.item_index limit 1)
 end as reflection,
 to_char(l.created_at at time zone 'Asia/Seoul','YYYY.MM.DD HH24:MI') time from audit_logs l join members m on m.id=l.actor
 left join members t on t.id=l.target left join departments d on d.id=l.department_id
 where ($1 and $2) or (l.target=$3 and l.action like '읽기%') or ($4 and l.department_id=$5 and l.action='부서 수정' and $3=$7)
 order by l.id desc limit 100 offset $6`,
    [
      me.admin,
      query.get("all") === "1",
      ownerId,
      me.editor,
      me.department_id,
      Math.max(0, Number(query.get("logPage")) || 0) * 100,
      me.id,
    ],
  );
  return {
    ownerStats,
    me,
    roster,
    year,
    years,
    departments,
    teams,
    standings,
    members,
    owner,
    sheets,
    sheet,
    counts,
    entries,
    logs,
    updated: new Date().toISOString(),
  };
}
