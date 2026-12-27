import { walletSql } from "./avatar";
import { z } from "zod";
import { check, type Db } from "./db";
import {
  allowOwner,
  memberFields,
  personFields,
  publicAvatar,
  profiles,
  withAvatar,
} from "./auth";
import {
  COMMENT_PAGE_SIZE,
  type Dashboard,
  type Member,
  type Person,
  type Stats,
  today,
  type Team,
  ranks,
} from "../domain/common";

export const screens = [
  "home",
  "avatar",
  "reading",
  "plans",
  "mission",
  "comment-stats",
  "rankings",
  "departments",
  "profile",
  "admin",
] as const;
export type Screen = (typeof screens)[number];

type Snapshot = Pick<
  Dashboard,
  | "wallet"
  | "year"
  | "years"
  | "commentStats"
  | "comments"
  | "commentCounts"
  | "departments"
  | "members"
  | "roster"
  | "sheets"
  | "counts"
  | "entries"
  | "logs"
> & {
  selected: string | null;
  person: Person | null;
  first_sheet: string | null;
  stats: (Stats & { included: boolean }) | null;
  plan: Dashboard["plan"];
  assigned_plan: string | null;
  completed: string[];
  month: number;
  monthly: number;
  groups: Team[];
};

// Only fixed SQL fragments are composed here. Every request value is a bound parameter.
// Keeping the projections in one statement gives all sections the same snapshot and
// avoids one cross-region round trip per section.
function list(enabled: boolean, sql: string) {
  return enabled
    ? `coalesce((select json_agg(item) from (${sql}) item),'[]'::json)`
    : "'[]'::json";
}
const personStats = `coalesce(t.count,0) count,coalesce(t.total,0) total,
 coalesce(t.ot,0) ot,coalesce(t.rounds,0) rounds`;
const departmentFields = `d.id,d.name,d.active,d.color,
 (select id from image_assets where department_id=d.id and status='ready') photo`;

export async function dashboard(
  db: Db,
  me: Member,
  query: URLSearchParams,
  screen?: Screen,
): Promise<Dashboard> {
  // Legacy /state must observe the same visibility rules as individual screens.
  const full = !screen;
  const home = screen === "home";
  const reading = full || screen === "reading";
  const plans = screen === "plans";
  const mission = screen === "mission";
  const commentStats = screen === "comment-stats";
  if (commentStats)
    check(me.admin || me.editor, "관리자와 임원만 댓글 집계를 볼 수 있습니다.");
  const day = mission ? z.iso.date().parse(query.get("day")) : null;
  const admin = screen === "admin";
  const planScope = plans && me.admin ? query.get("department") : null;
  if (plans && !me.admin && query.has("department"))
    check(me.editor && query.get("department") === me.department_id);
  const now = today();
  const requestedMonth = query.has("month") ? Number(query.get("month")) : null;
  check(
    requestedMonth === null ||
      (Number.isInteger(requestedMonth) &&
        requestedMonth >= 1 &&
        requestedMonth <= 12),
    "월을 확인해 주세요.",
    400,
  );
  if (admin) check(me.admin);
  const detail = screen === "departments" && query.has("department");

  const groups =
    full || home || screen === "rankings" || screen === "departments";
  const ownerId = (reading && query.get("member")) || me.id;
  const proxy = ownerId !== me.id;
  const sheetId = reading ? query.get("sheet") || null : null;
  const allLogs = me.admin && (admin || full) && query.get("all") === "1";
  const logs =
    (full && !proxy) ||
    screen === "profile" ||
    allLogs ||
    (proxy && me.admin && !sheetId);
  const members =
    me.admin &&
    (full || (admin && (!query.get("all") || query.get("all") === "members")));
  const roster =
    (full && me.editor) ||
    (detail &&
      (me.admin ||
        (me.editor && query.get("department") === me.department_id)));
  const chapter = reading ? query.get("chapter") : null;
  const year =
    Number(query.get("year")) || (day ? Number(day.slice(0, 4)) : null);
  if (day)
    check(
      day.startsWith(year + "-") && year && year >= 2000 && year <= 2100,
      "미션 연도와 날짜를 확인해 주세요.",
      400,
    );
  const autoSheet =
    mission ||
    (screen === "reading" &&
      !proxy &&
      !sheetId &&
      query.get("primary") === "1");
  const page = (key: string) =>
    Math.min(10000000, Math.max(0, Math.floor(Number(query.get(key)) || 0)));

  const r = await db.one<Snapshot>(
    `
   with base as (
    select coalesce($1::int,(select max(year) from reading_years where year=$2),
                     (select max(year) from reading_years)) as year,
      $3::uuid owner_id, $4::uuid actor, $5::uuid requested_sheet, $6::int book, $7::int chapter,
      $8::int entry_offset, $9::int log_offset, $10::boolean all_logs,
      $11::boolean is_admin, $12::boolean is_editor, $13::uuid my_dept, $14::uuid department
   ), params as (
    select b.*, ${autoSheet ? "(select id from reading_sheets s where s.member_id=b.owner_id and s.year=b.year and not s.archived order by s.created_at,s.id limit 1)" : "b.requested_sheet"} as sheet, $17::date as mission_day, $18::int comment_offset, make_date(b.year,coalesce($15::int, case when b.year>$2 then 1 when b.year<$2 then 12 else $16::int end),1) period
    from base b
   )
   select ${walletSql("c.actor")} as wallet, c.year,c.sheet as selected,extract(month from c.period)::int as "month",
    ${
      plans || mission || home
        ? `coalesce((select json_object_agg(k.day,k.n) from (
      select to_char(mission_date,'YYYY-MM-DD') as day,count(*)::int n from mission_comments
      where mission_date >= make_date(c.year,1,1) and mission_date < make_date(c.year+1,1,1) group by mission_date
    ) k),'{}'::json)`
        : "'{}'::json"
    } "commentCounts",
    ${list(
      mission,
      `
      select mc.id,m.name,${publicAvatar},mc.author_id=c.actor as mine,mc.passage,mc.body,
       to_char(mc.created_at at time zone 'Asia/Seoul','YYYY.MM.DD HH24:MI') as time
      from mission_comments mc join ${profiles} on m.id=mc.author_id
      where mc.mission_date=c.mission_day order by mc.created_at desc,mc.id desc
      limit ${COMMENT_PAGE_SIZE} offset $18
    `,
    )} comments,
    ${list(
      commentStats,
      // Count each comment once. Only the selected year's monthly breakdown
      // is sent alongside the lifetime total. No text or reading data is needed.
      `
      select m.id,m.name,m.department_id,m.active,${publicAvatar},coalesce(a.total,0) as total,
        coalesce(a.months,'{}'::json) as months
      from ${profiles} left join (
        select author_id,sum(n)::int as total,
          json_object_agg(extract(month from period)::int,n)
            filter(where extract(year from period)=c.year) as months
        from (
          select author_id,date_trunc('month',mission_date::timestamp) as period,count(*)::int as n
          from mission_comments group by author_id,period
        ) monthly group by author_id
      ) a on a.author_id=m.id
      where m.active or a.total>0
    `,
    )} "commentStats",
    ${reading || home ? "coalesce((select total from monthly_readers where member_id=c.owner_id and period=c.period),0)" : "0"} monthly,
    ${plans && me.admin ? "(select version from reading_plans where year=c.year and (department_id is null or department_id=c.my_dept) order by department_id nulls last limit 1)" : "null"} assigned_plan,
    ${
      full || home || plans || mission
        ? `(select json_build_object('version',p.version,'title',p.title,'department_id',p.department_id,'days',p.days)
     from reading_plans p where p.year=c.year and (p.department_id is null or p.department_id=${plans && me.admin ? "c.department" : "(select department_id from members where id=c.owner_id)"}) order by p.department_id nulls last limit 1)`
        : "null"
    } plan,
    ${home || plans || mission || (full && !chapter) ? `coalesce((select json_agg(distinct e.book_id||'-'||e.chapter) from reading_sheets s cross join lateral (select * from reading_chapter_counts where sheet_id=s.id offset 0) e where s.member_id=c.owner_id and s.year=c.year),'[]')` : "'[]'::json"} completed,
    (select json_agg(y order by y.year desc) from (select year,closed from reading_years) y) years,
    ${proxy ? `(select row_to_json(a) from (select ${personFields} from ${profiles} where m.id=c.owner_id) a)` : "null"} person,
    ${
      reading || home
        ? `(select row_to_json(a) from (
      select p.included,${personStats} from member_reading_years p
      left join member_reading_totals t using(member_id,year)
      where p.year=c.year and p.member_id=c.owner_id
    ) a)`
        : "null"
    } stats,
    ${list(
      (!reading && !home) || logs,
      `
      select ${departmentFields} from departments d where d.active or c.is_admin ${commentStats ? "or exists(select 1 from members m where m.department_id=d.id)" : ""} order by d.name
    `,
    )} departments,
    ${list(
      groups,
      `
      select ${departmentFields},coalesce(sum(r.total),0)::int total
      from departments d left join monthly_readers r on d.id=r.department_id and r.period=c.period and r.included
      group by d.id having d.active or coalesce(sum(r.total),0)>0
    `,
    )} groups,
    ${list(
      members,
      `
      select ${memberFields},p.included,p.ranking_department_id group_id from ${profiles}
      left join member_reading_years p on p.member_id=m.id and p.year=c.year order by name,login_name
    `,
    )} members,
    ${list(
      roster,
      `
      select ${personFields},coalesce(r.total,0) monthly,coalesce(t.count,0) count,
        coalesce(r.included,false) included,r.department_id group_id from ${profiles}
        left join monthly_readers r on r.member_id=m.id and r.period=c.period
        left join member_reading_totals t on t.member_id=m.id and t.year=c.year
        where m.department_id=coalesce(c.department,c.my_dept)
        and (c.is_admin or (m.department_id=c.my_dept and m.active)) order by m.name
    `,
    )} roster,
    ${home || plans ? " (select id from reading_sheets where member_id=c.owner_id and year=c.year and not archived order by created_at,id limit 1)" : "null"} first_sheet,
    ${list(
      reading || mission,
      `
      select s.id,s.member_id,s.name,s.year,s.archived,
       st.*
      from reading_sheets s
      cross join lateral (
       select count(*) count,coalesce(sum(times),0) total,count(*) filter(where book_id<=39) ot,
        case when count(*)=1189 then min(times) else 0 end rounds
       from reading_chapter_counts ch where ch.sheet_id=s.id
      ) st
      where s.member_id=c.owner_id and s.year=c.year
      order by s.archived,s.created_at,s.id
    `,
    )} sheets,
    ${
      (autoSheet || sheetId) && (full || !chapter)
        ? `coalesce((select json_object_agg(a.key,a.times) from (
      select book_id||'-'||chapter as key,times from reading_chapter_counts where sheet_id=c.sheet
    ) a),'{}'::json)`
        : "'{}'::json"
    } counts,
    ${list(
      reading || home,
      `
      select e.id,e.sheet_id,s.name sheet_name,e.book_id,e.chapter,e.end_chapter,e.delta,to_char(e.read_date,'YYYY-MM-DD') date,m.name as by,${publicAvatar},
        case when s.member_id=c.actor then e.reflection end as reflection
      from reading_events e join reading_sheets s on s.id=e.sheet_id join ${profiles} on m.id=e.recorded_by
      where s.member_id=c.owner_id and s.year=c.year and e.voided_at is null
        and (c.sheet is null or e.sheet_id=c.sheet)
        and (c.chapter is null or (e.book_id=c.book and c.chapter between e.chapter and e.end_chapter))
      order by e.read_date desc,e.created_at desc,e.id
      limit ${home ? "4" : "51"} offset $8
    `,
    )} entries,
    ${list(
      logs,
      `
      select l.id::text id,m.name actor,${publicAvatar},coalesce(t.name,d.name,'청년회') target,l.reason,l.action,l.detail,
      case when l.target=c.actor and not c.all_logs and l.detail ? 'mutationId' then
        (select e.reflection from reading_events e
         where e.mutation_id=(l.detail->>'mutationId')::uuid and e.voided_at is null
           and e.item_index between coalesce((l.detail->>'firstItem')::int,0)
             and coalesce((l.detail->>'lastItem')::int,2147483647)
           and (not (l.detail ? 'bookId') or e.book_id=(l.detail->>'bookId')::int)
         order by e.item_index limit 1)
      end as reflection,
      to_char(l.created_at at time zone 'Asia/Seoul','YYYY.MM.DD HH24:MI') time
      from audit_logs l join ${profiles} on m.id=l.actor
      left join members t on t.id=l.target left join departments d on d.id=l.department_id
      where (c.is_admin and c.all_logs) or (l.target=c.owner_id and (l.action like '읽기%' or l.action in ('아바타 회수','아바타 랜덤')))
      order by l.id desc limit 100 offset $9
    `,
    )} logs
   from params c`,
    [
      year,
      Number(now.slice(0, 4)),
      ownerId,
      me.id,
      sheetId,
      chapter ? query.get("book") : null,
      chapter,
      reading ? page("page") * 50 : 0,
      page("logPage") * 100,
      allLogs,
      me.admin,
      me.editor,
      me.department_id,
      detail ? query.get("department") : planScope,
      requestedMonth,
      Number(now.slice(5, 7)),
      day,
      mission ? page("page") * COMMENT_PAGE_SIZE : 0,
    ],
  );

  check(
    r.years?.some((y) => y.year === r.year),
    "개설된 연도가 아닙니다.",
    400,
  );
  // A save can change the viewer's look after authentication in this transaction.
  me = {
    ...me,
    preferPhoto: !r.wallet.look && !!me.photo,
    avatar: r.wallet.visible ? (r.wallet.look ?? me.avatar) : null,
  };
  const owner = proxy ? r.person && withAvatar(r.person) : me;
  check(owner, "요청한 정보를 찾을 수 없습니다.", 404);
  allowOwner(me, owner);
  const sheet = r.sheets.find((s) => s.id === r.selected) ?? null;
  check(!sheetId || sheet, "이 읽기표에 접근할 수 없습니다.");
  const { included, ...ownerStats } = r.stats ?? {
    included: false,
    count: 0,
    total: 0,
    ot: 0,
    rounds: 0,
  };
  return {
    wallet: r.wallet,
    commentStats: r.commentStats.map(withAvatar),
    commentCounts: r.commentCounts,
    comments: r.comments.map(withAvatar),
    ownerStats,
    ownerIncluded: included,
    firstSheetId:
      r.first_sheet ?? r.sheets.find((s) => !s.archived)?.id ?? null,
    me,
    owner,
    year: r.year,
    years: r.years,
    roster: r.roster.map(withAvatar),
    month: r.month,
    monthly: r.monthly,
    plan: r.plan,
    ownPlan: !plans || !me.admin || r.assigned_plan === r.plan?.version,
    completed: r.completed,
    members: r.members.map(withAvatar),
    departments: r.departments,
    teams: ranks(
      r.groups,
      (t) => t.total,
      (t) => t.name,
    ),

    sheets: r.sheets,
    sheet,
    counts: r.counts,
    entries: r.entries.map(withAvatar),
    logs: r.logs.map(withAvatar),
    updated: new Date().toISOString(),
  };
}
