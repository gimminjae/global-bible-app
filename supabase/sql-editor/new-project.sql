-- 구리청년 성경읽기 · npm run db:sql
-- 신규 프로젝트 전용. youth 스키마와 youth_app 역할이 없는 DB에서 한 번 실행하세요.
-- 묵상 기능이 포함되어 있습니다. 비밀번호와 예시 회원은 이 파일에 넣지 않습니다.
-- 실행 후 .env.local을 설정하고 npm run db:setup으로 서버 계정과 첫 관리자를 활성화하세요.
begin;
set local lock_timeout = '5s';

create schema youth;
revoke all on schema youth from public;
set local search_path = youth, pg_catalog;
create table departments (
 id uuid primary key default gen_random_uuid(), name text not null unique,
 color text not null check(color ~ '^#[0-9A-Fa-f]{6}$'), active boolean not null default true
);
create table members (
 id uuid primary key default gen_random_uuid(), name text not null, login_name text not null unique,
 password_hash text not null, must_change boolean not null default true,
 admin boolean not null default false, active boolean not null default true,
 department_id uuid references departments, unique(department_id,id)
);
create index members_department on members(department_id,active);
create table department_editors (
 department_id uuid not null, member_id uuid not null unique, granted_by uuid not null references members,
 primary key(department_id,member_id),
 foreign key(department_id,member_id) references members(department_id,id)
);
create table sessions (
 token_hash text primary key, member_id uuid not null references members, expires_at timestamptz not null
);
create index session_owner on sessions(member_id);
create index expiry on sessions(expires_at);
create table login_attempts (key text primary key, attempts int not null, expires_at timestamptz not null);
create table reading_years (
 year int primary key check(year between 2000 and 2100), closed boolean not null default false,
 changed_at timestamptz not null default now()
);
create table member_reading_years (
 member_id uuid references members, year int references reading_years,
 ranking_department_id uuid references departments, included boolean not null default true, exclusion_reason text,
 primary key(member_id,year)
);
create index year_dept on member_reading_years(year,ranking_department_id);
create table reading_sheets (
 id uuid primary key default gen_random_uuid(), member_id uuid not null references members, year int not null,
 name text not null, archived boolean not null default false, created_at timestamptz not null default now(),
 foreign key (member_id,year) references member_reading_years, unique(id,year)
);
create index sheet_owner on reading_sheets(member_id,year);
create table bible_books (id smallint primary key, code text unique not null,name text not null,size smallint not null);
create table bible_chapters (book_id smallint references bible_books, chapter smallint, primary key(book_id,chapter));
create table mutation_requests(
 id uuid primary key default gen_random_uuid(),actor uuid not null references members, request_id uuid not null,
 payload_hash text not null, result jsonb, created_at timestamptz not null default now(),unique(actor,request_id)
);
create table reading_events (
 id uuid primary key default gen_random_uuid(),sheet_id uuid not null,year int not null,
 book_id smallint not null,chapter smallint not null,read_date date not null,recorded_by uuid not null references members,
 created_at timestamptz not null default clock_timestamp(), voided_at timestamptz,voided_by uuid references members,
 mutation_id uuid references mutation_requests,item_index int not null default 0,unique(mutation_id,item_index),
 foreign key(sheet_id,year) references reading_sheets(id,year), foreign key(book_id,chapter) references bible_chapters,
 check (extract(year from read_date) = year), check ((voided_at is null)=(voided_by is null))
);
create function check_date() returns trigger language plpgsql set search_path='' as $$
begin
 if new.read_date > (now() at time zone 'Asia/Seoul')::date then raise exception 'future read date'; end if;
 return new;
end $$;
create trigger read_date_check before insert or update of read_date on reading_events for each row execute function check_date();
create index live_chapters on reading_events(sheet_id,book_id,chapter) where voided_at is null;
create index live_recent on reading_events(sheet_id,read_date desc,created_at desc) where voided_at is null;
create table audit_logs(
 id bigint generated always as identity primary key, actor uuid not null references members, target uuid references members,
 department_id uuid references departments,action text not null, reason text, detail jsonb not null,created_at timestamptz not null default now()
);
create index audit_target on audit_logs(target,created_at desc);
create table image_assets (
 id uuid primary key, member_id uuid references members, department_id uuid references departments,
 uploader uuid not null references members, s3_key text not null unique,
 status text not null check(status in ('pending','ready','retired')), size_bytes int, created_at timestamptz not null default now(),
 check(num_nonnulls(member_id,department_id)=1)
);
create unique index member_photo on image_assets(member_id) where status='ready';
create unique index department_photo on image_assets(department_id) where status='ready';
-- All runtime queries use a server-only role in an unexposed schema.
create role youth_app nologin;
grant usage on schema youth to youth_app;
grant select on all tables in schema youth to youth_app;
grant insert,update on departments,members,reading_years,member_reading_years,reading_sheets,reading_events,mutation_requests,image_assets to youth_app;
grant insert,delete on sessions,department_editors to youth_app;
grant insert,update,delete on login_attempts to youth_app;
grant insert on audit_logs to youth_app;
grant usage on all sequences in schema youth to youth_app;

-- A reread can have its own reflection, even on the same day and sheet.
alter table youth.reading_events
  add column if not exists reflection text
  check (char_length(reflection) between 1 and 2000);

-- The hosted Edge Function uses Supabase's built-in postgres connection.
-- SET LOCAL ROLE limits each transaction to the existing youth_app grants.
do $role$
begin
  if to_regclass('youth.members') is null or to_regrole('youth_app') is null then
    raise exception '먼저 new-project.sql로 youth 스키마와 youth_app 역할을 생성하세요.';
  end if;
  if current_setting('server_version_num')::integer >= 160000 then
    if not pg_has_role('postgres', 'youth_app', 'SET') then
      execute 'grant youth_app to postgres with inherit false, set true';
    end if;
  elsif not pg_has_role('postgres', 'youth_app', 'MEMBER') then
    grant youth_app to postgres;
  end if;
end;
$role$;

-- Run in one transaction. Keep existing writes out only while installing and backfilling.
set local lock_timeout = '5s';
lock table youth.member_reading_years, youth.reading_events in share row exclusive mode;

create table if not exists youth.member_reading_totals (
  member_id uuid not null, year integer not null,
  count integer not null, total integer not null, ot integer not null, rounds integer not null,
  primary key (member_id,year),
  foreign key (member_id,year) references youth.member_reading_years on delete cascade
);
create table if not exists youth.department_reading_totals (
  department_id uuid references youth.departments on delete cascade,
  year integer references youth.reading_years on delete cascade,
  size integer not null, count integer not null, total integer not null,
  participants integer not null, finished integer not null,
  primary key (department_id,year)
);
revoke all on youth.member_reading_totals,youth.department_reading_totals from public;
grant select on youth.member_reading_totals,youth.department_reading_totals to youth_app;

-- Serialize members in the same department before taking the aggregate snapshot.
create or replace function youth.refresh_team(d uuid, y integer) returns void
language plpgsql set search_path = '' as $$
begin
  if d is null then return; end if;
  perform 1 from youth.departments where id=d for no key update;
  insert into youth.department_reading_totals(department_id,year,size,count,total,participants,finished)
  select d,y,count(*),coalesce(sum(t.count),0),coalesce(sum(t.total),0),
         count(*) filter(where t.count>0),count(*) filter(where t.count=1189)
  from youth.member_reading_years p left join youth.member_reading_totals t using(member_id,year)
  where p.year=y and p.included and p.ranking_department_id=d
  having count(*)>0
  on conflict(department_id,year) do update set
    size=excluded.size,count=excluded.count,total=excluded.total,
    participants=excluded.participants,finished=excluded.finished;
  if not found then
    delete from youth.department_reading_totals where department_id=d and year=y;
  end if;
end $$;

-- NULL is the installation/rebuild path. A normal batch only visits touched member-years.
create or replace function youth.refresh_readers(ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  if cardinality(ids)=0 then return; end if;
  for r in
    select p.member_id,p.year from youth.member_reading_years p
    where ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids))
    order by p.member_id,p.year for no key update
  loop
    insert into youth.member_reading_totals(member_id,year,count,total,ot,rounds)
    select r.member_id,r.year,count(*),coalesce(sum(times),0),
           count(*) filter(where book_id<=39),case when count(*)=1189 then min(times) else 0 end
    from (
      select e.book_id,e.chapter,count(*) times
      from youth.reading_sheets s join youth.reading_events e on e.sheet_id=s.id
      where s.member_id=r.member_id and s.year=r.year and e.voided_at is null
      group by e.book_id,e.chapter
    ) chapters
    on conflict(member_id,year) do update set
      count=excluded.count,total=excluded.total,ot=excluded.ot,rounds=excluded.rounds;
  end loop;
  for r in
    select distinct p.ranking_department_id,p.year from youth.member_reading_years p
    where p.ranking_department_id is not null and (ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids)))
    order by 1,2
  loop
    perform youth.refresh_team(r.ranking_department_id,r.year);
  end loop;
end $$;

-- Transition tables make 1,189 inserted chapters one refresh per member, not per chapter.
create or replace function youth.reading_totals_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  if tg_op='INSERT' then
    ids:=array(select distinct sheet_id from new_rows);
  elsif tg_op='DELETE' then
    ids:=array(select distinct sheet_id from old_rows);
  else
    ids:=array(select sheet_id from old_rows union select sheet_id from new_rows);
  end if;
  perform youth.refresh_readers(ids);
  return null;
end $$;
create or replace function youth.reading_membership_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into youth.member_reading_totals values(new.member_id,new.year,0,0,0,0)
      on conflict do nothing;
  end if;
  if tg_op='DELETE' or (tg_op='UPDATE' and old.ranking_department_id is distinct from new.ranking_department_id) then
    perform youth.refresh_team(old.ranking_department_id,old.year);
  end if;
  if tg_op<>'DELETE' then
    perform youth.refresh_team(new.ranking_department_id,new.year);
  end if;
  return null;
end $$;
revoke all on function youth.refresh_team(uuid,integer),youth.refresh_readers(uuid[]),
  youth.reading_totals_changed(),youth.reading_membership_changed() from public, youth_app;

create or replace trigger totals_after_insert after insert on youth.reading_events
  referencing new table as new_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_update after update on youth.reading_events
  referencing old table as old_rows new table as new_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_delete after delete on youth.reading_events
  referencing old table as old_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_membership after insert or delete or update of included,ranking_department_id
  on youth.member_reading_years for each row execute function youth.reading_membership_changed();

select youth.refresh_readers(null);

-- Validate against the original events before committing the backfill.
do $verify$
declare diff record;
begin
  with chapters as (
    select s.member_id,s.year,e.book_id,e.chapter,count(*) times
    from youth.reading_sheets s join youth.reading_events e on s.id=e.sheet_id
    where e.voided_at is null group by 1,2,3,4
  ), people as (
    select p.member_id,p.year,count(c.chapter) count,coalesce(sum(c.times),0) total,
           count(*) filter(where c.book_id<=39) ot,
           case when count(c.chapter)=1189 then min(c.times) else 0 end rounds
    from youth.member_reading_years p left join chapters c using(member_id,year)
    group by 1,2
  ), teams as (
    select p.ranking_department_id department_id,p.year,count(*) size,sum(a.count) count,
           sum(a.total) total,count(*) filter(where a.count>0) participants,
           count(*) filter(where a.count=1189) finished
    from youth.member_reading_years p join people a using(member_id,year)
    where p.included and p.ranking_department_id is not null group by 1,2
  )
  select
   (select count(*) from people a full join youth.member_reading_totals b using(member_id,year)
     where (a.count,a.total,a.ot,a.rounds) is distinct from (b.count,b.total,b.ot,b.rounds)) member_errors,
   (select count(*) from teams a full join youth.department_reading_totals b using(department_id,year)
     where (a.size,a.count,a.total,a.participants,a.finished)
       is distinct from (b.size,b.count,b.total,b.participants,b.finished)) team_errors into diff;
  if diff.member_errors<>0 or diff.team_errors<>0 then
    raise exception '읽기 기록과 집계가 일치하지 않습니다.';
  end if;
end $verify$;

-- Youth-only project. Keep the existing yearly progress counters separate.
set local search_path = youth, pg_catalog;
insert into departments(name,color) values
 ('기쁨부','#147b70'),('동행부','#5879be'),('열매부','#bf7343')
on conflict(name) do nothing;

create table reading_plans (
 year int not null references reading_years,
 department_id uuid references departments,
 title text not null check(length(title) between 1 and 60),
 days jsonb not null check(jsonb_typeof(days)='object'),
 version uuid primary key default gen_random_uuid(),
 updated_by uuid references members,
 updated_at timestamptz not null default now(),
 unique nulls not distinct (year,department_id)
);
create table monthly_readers (
 period date check(extract(day from period)=1),
 member_id uuid references members,
 department_id uuid references departments,
 included boolean not null,
 total int not null default 0 check(total>=0),
 primary key(period,member_id)
);
create index month_department on monthly_readers(period,department_id) where included;
create function youth.assign_months() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   insert into youth.monthly_readers(period,member_id,department_id,included)
   select make_date(new.year,n,1),new.member_id,new.ranking_department_id,new.included
   from generate_series(1,12) n;
 else
   -- A transfer never rewrites this month's team or a historical result.
   update youth.monthly_readers r set included=new.included,
     department_id=case when r.period>date_trunc('month',now() at time zone 'Asia/Seoul')::date
       then new.ranking_department_id else r.department_id end
   where r.member_id=new.member_id
     and r.period between make_date(new.year,1,1) and make_date(new.year,12,1);
 end if;
 return null;
end $$;
create trigger assign_reader_months after insert or update of included,ranking_department_id
 on member_reading_years for each row execute function youth.assign_months();

insert into monthly_readers(period,member_id,department_id,included,total)
 select make_date(p.year,n,1),p.member_id,p.ranking_department_id,p.included,coalesce(e.total,0)
 from member_reading_years p cross join generate_series(1,12) n
 left join (
   select s.member_id,s.year,extract(month from read_date) m,count(*) total
   from reading_sheets s join reading_events r on r.sheet_id=s.id
   where voided_at is null group by 1,2,3
 ) e on e.member_id=p.member_id and e.year=p.year and e.m=n;

-- Apply deltas once per affected person and month, including both sides of a correction.
create function youth.monthly_delta() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 changes text;
 r record;
begin
 if tg_op<>'DELETE' then
   changes := 'select sheet_id,read_date,1 delta from new_rows where voided_at is null';
 end if;
 if tg_op<>'INSERT' then
   changes := concat_ws(' union all ',changes,'select sheet_id,read_date,-1 delta from old_rows where voided_at is null');
 end if;
 for r in execute
   'select date_trunc(''month'',e.read_date::timestamp)::date period,s.member_id,sum(delta) delta
    from (' || changes || ') e join youth.reading_sheets s on s.id=e.sheet_id
    group by 1,2 order by 1,2'
 loop
   update youth.monthly_readers set total=total+r.delta where period=r.period and member_id=r.member_id;
   if not found then raise exception 'missing monthly membership'; end if;
 end loop;
 return null;
end $$;
create trigger monthly_insert after insert on reading_events referencing new table as new_rows
 for each statement execute function youth.monthly_delta();
create trigger monthly_update after update on reading_events referencing old table as old_rows new table as new_rows
 for each statement execute function youth.monthly_delta();
create trigger monthly_delete after delete on reading_events referencing old table as old_rows
 for each statement execute function youth.monthly_delta();

revoke all on function youth.assign_months(),youth.monthly_delta() from public,youth_app;
grant select on youth.monthly_readers to youth_app;
grant select,insert,update,delete on youth.reading_plans to youth_app;

-- One immutable row per contiguous passage. Run in a transaction, before the new API.
set local lock_timeout = '6s';
set local search_path = pg_catalog, youth, pg_temp;
select pg_advisory_xact_lock(734210);
lock table youth.reading_events in access exclusive mode;

-- Do not merge separate submissions, notes, dates, actors or legacy voids.
-- Keep the first event ID and item index so audit links still resolve.
create temporary table old_passages on commit drop as
select sheet_id,year,book_id,chapter,read_date,recorded_by,mutation_id,reflection
from youth.reading_events where voided_at is null;

alter table youth.reading_events
 add column end_chapter smallint,
 add column delta integer not null default 1,
 add foreign key (book_id,end_chapter) references youth.bible_chapters,
 add check (end_chapter >= chapter),
 add check (delta=1 or (delta<0 and delta >= -1000000 and reflection is null));

-- Skip re-counting intermediate rows during compaction. The two-way check below
-- must succeed before any application can see the new representation.
alter table youth.reading_events disable trigger totals_after_update;
alter table youth.reading_events disable trigger totals_after_delete;
alter table youth.reading_events disable trigger monthly_update;
alter table youth.reading_events disable trigger monthly_delete;

create temporary table compact_ranges on commit drop as
with numbered as (
 select id,mutation_id,sheet_id,book_id,read_date,recorded_by,reflection,chapter,
        chapter - row_number() over (
          partition by mutation_id,sheet_id,book_id,read_date,recorded_by,reflection
          order by chapter,item_index) as island
 from youth.reading_events where mutation_id is not null and voided_at is null
)
select (array_agg(id order by chapter))[1] as keep_id,
       (array_agg(id order by chapter))[2:] as merged_ids,max(chapter) as last_chapter
from numbered
group by mutation_id,sheet_id,book_id,read_date,recorded_by,reflection,island
having count(*)>1 and count(*)=max(chapter)-min(chapter)+1 and count(distinct chapter)=count(*);

delete from youth.reading_events e where e.id in (select unnest(merged_ids) from compact_ranges);
update youth.reading_events e set end_chapter=c.last_chapter from compact_ranges c where e.id=c.keep_id;
update youth.reading_events set end_chapter=chapter where end_chapter is null;
alter table youth.reading_events alter column end_chapter set not null;
alter table youth.reading_events enable trigger totals_after_update;
alter table youth.reading_events enable trigger totals_after_delete;
alter table youth.reading_events enable trigger monthly_update;
alter table youth.reading_events enable trigger monthly_delete;

do $verify$
begin
 if exists (
   with expanded as (
     select sheet_id,year,book_id,n as chapter,read_date,recorded_by,mutation_id,reflection
     from youth.reading_events e cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
     where voided_at is null
   )
   (table old_passages except all table expanded)
   union all
   (table expanded except all table old_passages)
 ) then raise exception '읽기 범위 전환 검증 실패'; end if;
end
$verify$;

-- Older single-chapter imports omit the upper bound.
create function youth.single_chapter_default() returns trigger
language plpgsql set search_path='' as $$
begin
 new.end_chapter:=new.chapter;
 return new;
end $$;
create trigger single_chapter_default before insert on youth.reading_events
 for each row when (new.end_chapter is null) execute function youth.single_chapter_default();
revoke all on function youth.single_chapter_default() from public,youth_app;
revoke update,delete on youth.reading_events from youth_app;

-- Derived, not persisted. A zero balance no longer completes a chapter.
create view youth.reading_chapter_counts with (security_invoker=true) as
 select e.sheet_id,e.book_id,n as chapter,sum(e.delta)::int as times
 from youth.reading_events e cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
 where e.voided_at is null
 group by e.sheet_id,e.book_id,n having sum(e.delta)>0;
revoke all on youth.reading_chapter_counts from public;
grant select on youth.reading_chapter_counts to youth_app;

create or replace function youth.refresh_readers(ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  if cardinality(ids)=0 then return; end if;
  for r in
    select p.member_id,p.year from youth.member_reading_years p
    where ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids))
    order by p.member_id,p.year for no key update
  loop
    insert into youth.member_reading_totals(member_id,year,count,total,ot,rounds)
    select r.member_id,r.year,count(*),coalesce(sum(times),0),
           count(*) filter(where book_id<=39),case when count(*)=1189 then min(times) else 0 end
    from (
      -- Restrict to this member before expanding ranges, including on a bulk import.
      with mine as materialized (
        select e.book_id,e.chapter,e.end_chapter,e.delta
        from youth.reading_sheets s join youth.reading_events e on e.sheet_id=s.id
        where s.member_id=r.member_id and s.year=r.year and e.voided_at is null
      )
      select e.book_id,n,sum(e.delta) times from mine e
      cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
      group by e.book_id,n having sum(e.delta)>0
    ) chapters
    on conflict(member_id,year) do update set
      count=excluded.count,total=excluded.total,ot=excluded.ot,rounds=excluded.rounds;
  end loop;
  for r in
    select distinct p.ranking_department_id,p.year from youth.member_reading_years p
    where p.ranking_department_id is not null and (ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids)))
    order by 1,2
  loop
    perform youth.refresh_team(r.ranking_department_id,r.year);
  end loop;
end $$;

create or replace function youth.monthly_delta() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 changes text;
 r record;
begin
 if tg_op<>'DELETE' then
   changes := 'select sheet_id,read_date,(end_chapter-chapter+1)*delta as delta from new_rows where voided_at is null';
 end if;
 if tg_op<>'INSERT' then
   changes := concat_ws(' union all ',changes,'select sheet_id,read_date,-(end_chapter-chapter+1)*delta as delta from old_rows where voided_at is null');
 end if;
 for r in execute
   'select date_trunc(''month'',e.read_date::timestamp)::date period,s.member_id,sum(delta) delta
    from (' || changes || ') e join youth.reading_sheets s on s.id=e.sheet_id
    group by 1,2 order by 1,2'
 loop
   update youth.monthly_readers set total=total+r.delta where period=r.period and member_id=r.member_id;
   if not found then raise exception 'missing monthly membership'; end if;
 end loop;
 return null;
end $$;

-- Keep one range row even when the same chapters were read multiple times.
-- Existing rows, monthly totals and per-chapter balances already use signed delta.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
do $upgrade$
declare
  prior_name name;
begin
  if exists (
    select from pg_constraint where conrelid='youth.reading_events'::regclass
    and conname='reading_events_signed_repeats'
  ) then return; end if;

  -- The original check was unnamed, so its generated suffix can differ.
  select conname into strict prior_name from pg_constraint
    where conrelid='youth.reading_events'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%(delta = 1)%'
      and pg_get_constraintdef(oid) like '%(reflection IS NULL)%';
  execute format('alter table youth.reading_events drop constraint %I,
    add constraint reading_events_signed_repeats check (
      delta between 1 and 1000000 or
      (delta between -1000000 and -1 and reflection is null)
    )',prior_name);
end
$upgrade$;

-- One shared conversation per calendar day. Never import private reading notes.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
create table if not exists youth.mission_comments (
  id uuid primary key default gen_random_uuid(),
  mission_date date not null,
  author_id uuid not null references youth.members(id),
  passage text not null check(length(passage) > 0),
  body text not null check(length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists mission_comments_thread
  on youth.mission_comments(mission_date, created_at desc, id desc);
create index if not exists mission_comments_author on youth.mission_comments(author_id);
alter table youth.mission_comments enable row level security;
revoke all on youth.mission_comments from public;
grant select,insert,delete on youth.mission_comments to youth_app;
-- Only the trusted application role uses this private schema. Its authenticated
-- handler derives the author from the session and scopes deletes to that author.
drop policy if exists mission_app on youth.mission_comments;
create policy mission_app on youth.mission_comments to youth_app using (true) with check (true);

-- Personal styling and permanent purchases only. Earnings come from live activity.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);

create table if not exists youth.member_avatars (
  member_id uuid primary key references youth.members(id),
  look jsonb not null check (jsonb_typeof(look) = 'object'),
  visible boolean not null,
  version uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
create table if not exists youth.avatar_purchases (
  member_id uuid not null references youth.members(id),
  item_id text not null,
  cost integer not null check(cost > 0),
  purchased_at timestamptz not null default now(),
  primary key (member_id, item_id)
);

alter table youth.member_avatars enable row level security;
alter table youth.avatar_purchases enable row level security;
revoke all on youth.member_avatars, youth.avatar_purchases from public;
grant select,insert,update on youth.member_avatars to youth_app;
grant select,insert on youth.avatar_purchases to youth_app;
-- The private youth_app role authenticates the session in youth-api.
drop policy if exists avatar_app on youth.member_avatars;
create policy avatar_app on youth.member_avatars to youth_app using (true) with check (true);
drop policy if exists purchase_app on youth.avatar_purchases;
create policy purchase_app on youth.avatar_purchases to youth_app using (true) with check (true);

-- Privileged assignment is separate from the editable members.admin flag.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
do $bootstrap$
begin
  if to_regclass('youth.super_admins') is null then
    create table youth.super_admins (
      member_id uuid primary key references youth.members(id)
    );
    -- Only bootstrap a unique existing administrator, never promote later admins on re-run.
    insert into youth.super_admins(member_id)
    select id from youth.members
    where active and admin and (select count(*) from youth.members where admin)=1;
  end if;
end
$bootstrap$;

alter table youth.super_admins enable row level security;
revoke all on youth.super_admins from public, youth_app;
grant select on youth.super_admins to youth_app;
drop policy if exists super_admin_lookup on youth.super_admins;
create policy super_admin_lookup on youth.super_admins for select to youth_app using (true);

-- Retain prior purchases. Only active items count toward ownership and spending.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
alter table youth.avatar_purchases add column if not exists revoked_at timestamptz;
-- Allow revocation and repurchase, never a change of owner or item.
grant update (revoked_at, cost, purchased_at) on youth.avatar_purchases to youth_app;


insert into youth.reading_years(year) values(2027) on conflict do nothing;
insert into youth.reading_plans(year,title,days) values
 (2027,'2027 청년회 성경 1독','{"2027-01-02":[{"book":1,"start":1,"end":3}],
"2027-01-03":[{"book":1,"start":4,"end":7}],
"2027-01-04":[{"book":1,"start":8,"end":10}],
"2027-01-05":[{"book":1,"start":11,"end":14}],
"2027-01-06":[{"book":1,"start":15,"end":18}],
"2027-01-07":[{"book":1,"start":19,"end":21}],
"2027-01-08":[{"book":1,"start":22,"end":25}],
"2027-01-09":[{"book":1,"start":26,"end":28}],
"2027-01-10":[{"book":1,"start":29,"end":32}],
"2027-01-11":[{"book":1,"start":33,"end":36}],
"2027-01-12":[{"book":1,"start":37,"end":39}],
"2027-01-13":[{"book":1,"start":40,"end":43}],
"2027-01-14":[{"book":1,"start":44,"end":46}],
"2027-01-15":[{"book":1,"start":47,"end":50}],
"2027-01-16":[{"book":2,"start":1,"end":4}],
"2027-01-17":[{"book":2,"start":5,"end":7}],
"2027-01-18":[{"book":2,"start":8,"end":11}],
"2027-01-19":[{"book":2,"start":12,"end":14}],
"2027-01-20":[{"book":2,"start":15,"end":18}],
"2027-01-21":[{"book":2,"start":19,"end":22}],
"2027-01-22":[{"book":2,"start":23,"end":25}],
"2027-01-23":[{"book":2,"start":26,"end":29}],
"2027-01-24":[{"book":2,"start":30,"end":32}],
"2027-01-25":[{"book":2,"start":33,"end":36}],
"2027-01-26":[{"book":2,"start":37,"end":40}],
"2027-01-27":[{"book":3,"start":1,"end":3}],
"2027-01-28":[{"book":3,"start":4,"end":7}],
"2027-01-29":[{"book":3,"start":8,"end":10}],
"2027-01-30":[{"book":3,"start":11,"end":14}],
"2027-01-31":[{"book":3,"start":15,"end":18}],
"2027-02-01":[{"book":3,"start":19,"end":21}],
"2027-02-02":[{"book":3,"start":22,"end":25}],
"2027-02-03":[{"book":3,"start":26,"end":27},{"book":4,"start":1,"end":1}],
"2027-02-04":[{"book":4,"start":2,"end":5}],
"2027-02-05":[{"book":4,"start":6,"end":9}],
"2027-02-06":[{"book":4,"start":10,"end":12}],
"2027-02-07":[{"book":4,"start":13,"end":16}],
"2027-02-08":[{"book":4,"start":17,"end":19}],
"2027-02-09":[{"book":4,"start":20,"end":23}],
"2027-02-10":[{"book":4,"start":24,"end":27}],
"2027-02-11":[{"book":4,"start":28,"end":30}],
"2027-02-12":[{"book":4,"start":31,"end":34}],
"2027-02-13":[{"book":4,"start":35,"end":36},{"book":5,"start":1,"end":1}],
"2027-02-14":[{"book":5,"start":2,"end":5}],
"2027-02-15":[{"book":5,"start":6,"end":9}],
"2027-02-16":[{"book":5,"start":10,"end":12}],
"2027-02-17":[{"book":5,"start":13,"end":16}],
"2027-02-18":[{"book":5,"start":17,"end":19}],
"2027-02-19":[{"book":5,"start":20,"end":23}],
"2027-02-20":[{"book":5,"start":24,"end":27}],
"2027-02-21":[{"book":5,"start":28,"end":30}],
"2027-02-22":[{"book":5,"start":31,"end":34}],
"2027-02-23":[{"book":6,"start":1,"end":3}],
"2027-02-24":[{"book":6,"start":4,"end":7}],
"2027-02-25":[{"book":6,"start":8,"end":11}],
"2027-02-26":[{"book":6,"start":12,"end":14}],
"2027-02-27":[{"book":6,"start":15,"end":18}],
"2027-02-28":[{"book":6,"start":19,"end":21}],
"2027-03-01":[{"book":6,"start":22,"end":24},{"book":7,"start":1,"end":1}],
"2027-03-02":[{"book":7,"start":2,"end":5}],
"2027-03-03":[{"book":7,"start":6,"end":8}],
"2027-03-04":[{"book":7,"start":9,"end":12}],
"2027-03-05":[{"book":7,"start":13,"end":15}],
"2027-03-06":[{"book":7,"start":16,"end":19}],
"2027-03-07":[{"book":7,"start":20,"end":21},{"book":8,"start":1,"end":2}],
"2027-03-08":[{"book":8,"start":3,"end":4},{"book":9,"start":1,"end":1}],
"2027-03-09":[{"book":9,"start":2,"end":5}],
"2027-03-10":[{"book":9,"start":6,"end":9}],
"2027-03-11":[{"book":9,"start":10,"end":12}],
"2027-03-12":[{"book":9,"start":13,"end":16}],
"2027-03-13":[{"book":9,"start":17,"end":19}],
"2027-03-14":[{"book":9,"start":20,"end":23}],
"2027-03-15":[{"book":9,"start":24,"end":27}],
"2027-03-16":[{"book":9,"start":28,"end":30}],
"2027-03-17":[{"book":9,"start":31,"end":31},{"book":10,"start":1,"end":3}],
"2027-03-18":[{"book":10,"start":4,"end":6}],
"2027-03-19":[{"book":10,"start":7,"end":10}],
"2027-03-20":[{"book":10,"start":11,"end":14}],
"2027-03-21":[{"book":10,"start":15,"end":17}],
"2027-03-22":[{"book":10,"start":18,"end":21}],
"2027-03-23":[{"book":10,"start":22,"end":24}],
"2027-03-24":[{"book":11,"start":1,"end":4}],
"2027-03-25":[{"book":11,"start":5,"end":8}],
"2027-03-26":[{"book":11,"start":9,"end":11}],
"2027-03-27":[{"book":11,"start":12,"end":15}],
"2027-03-28":[{"book":11,"start":16,"end":18}],
"2027-03-29":[{"book":11,"start":19,"end":22}],
"2027-03-30":[{"book":12,"start":1,"end":4}],
"2027-03-31":[{"book":12,"start":5,"end":7}],
"2027-04-01":[{"book":12,"start":8,"end":11}],
"2027-04-02":[{"book":12,"start":12,"end":14}],
"2027-04-03":[{"book":12,"start":15,"end":18}],
"2027-04-04":[{"book":12,"start":19,"end":22}],
"2027-04-05":[{"book":12,"start":23,"end":25}],
"2027-04-06":[{"book":13,"start":1,"end":4}],
"2027-04-07":[{"book":13,"start":5,"end":7}],
"2027-04-08":[{"book":13,"start":8,"end":11}],
"2027-04-09":[{"book":13,"start":12,"end":15}],
"2027-04-10":[{"book":13,"start":16,"end":18}],
"2027-04-11":[{"book":13,"start":19,"end":22}],
"2027-04-12":[{"book":13,"start":23,"end":25}],
"2027-04-13":[{"book":13,"start":26,"end":29}],
"2027-04-14":[{"book":14,"start":1,"end":4}],
"2027-04-15":[{"book":14,"start":5,"end":7}],
"2027-04-16":[{"book":14,"start":8,"end":11}],
"2027-04-17":[{"book":14,"start":12,"end":14}],
"2027-04-18":[{"book":14,"start":15,"end":18}],
"2027-04-19":[{"book":14,"start":19,"end":22}],
"2027-04-20":[{"book":14,"start":23,"end":25}],
"2027-04-21":[{"book":14,"start":26,"end":29}],
"2027-04-22":[{"book":14,"start":30,"end":32}],
"2027-04-23":[{"book":14,"start":33,"end":36}],
"2027-04-24":[{"book":15,"start":1,"end":4}],
"2027-04-25":[{"book":15,"start":5,"end":7}],
"2027-04-26":[{"book":15,"start":8,"end":10},{"book":16,"start":1,"end":1}],
"2027-04-27":[{"book":16,"start":2,"end":4}],
"2027-04-28":[{"book":16,"start":5,"end":8}],
"2027-04-29":[{"book":16,"start":9,"end":12}],
"2027-04-30":[{"book":16,"start":13,"end":13},{"book":17,"start":1,"end":2}],
"2027-05-01":[{"book":17,"start":3,"end":6}],
"2027-05-02":[{"book":17,"start":7,"end":9}],
"2027-05-03":[{"book":17,"start":10,"end":10},{"book":18,"start":1,"end":3}],
"2027-05-04":[{"book":18,"start":4,"end":7}],
"2027-05-05":[{"book":18,"start":8,"end":10}],
"2027-05-06":[{"book":18,"start":11,"end":14}],
"2027-05-07":[{"book":18,"start":15,"end":17}],
"2027-05-08":[{"book":18,"start":18,"end":21}],
"2027-05-09":[{"book":18,"start":22,"end":25}],
"2027-05-10":[{"book":18,"start":26,"end":28}],
"2027-05-11":[{"book":18,"start":29,"end":32}],
"2027-05-12":[{"book":18,"start":33,"end":35}],
"2027-05-13":[{"book":18,"start":36,"end":39}],
"2027-05-14":[{"book":18,"start":40,"end":42},{"book":19,"start":1,"end":1}],
"2027-05-15":[{"book":19,"start":2,"end":4}],
"2027-05-16":[{"book":19,"start":5,"end":8}],
"2027-05-17":[{"book":19,"start":9,"end":12}],
"2027-05-18":[{"book":19,"start":13,"end":15}],
"2027-05-19":[{"book":19,"start":16,"end":19}],
"2027-05-20":[{"book":19,"start":20,"end":22}],
"2027-05-21":[{"book":19,"start":23,"end":26}],
"2027-05-22":[{"book":19,"start":27,"end":30}],
"2027-05-23":[{"book":19,"start":31,"end":33}],
"2027-05-24":[{"book":19,"start":34,"end":37}],
"2027-05-25":[{"book":19,"start":38,"end":40}],
"2027-05-26":[{"book":19,"start":41,"end":44}],
"2027-05-27":[{"book":19,"start":45,"end":48}],
"2027-05-28":[{"book":19,"start":49,"end":51}],
"2027-05-29":[{"book":19,"start":52,"end":55}],
"2027-05-30":[{"book":19,"start":56,"end":58}],
"2027-05-31":[{"book":19,"start":59,"end":62}],
"2027-06-01":[{"book":19,"start":63,"end":66}],
"2027-06-02":[{"book":19,"start":67,"end":69}],
"2027-06-03":[{"book":19,"start":70,"end":73}],
"2027-06-04":[{"book":19,"start":74,"end":76}],
"2027-06-05":[{"book":19,"start":77,"end":80}],
"2027-06-06":[{"book":19,"start":81,"end":84}],
"2027-06-07":[{"book":19,"start":85,"end":87}],
"2027-06-08":[{"book":19,"start":88,"end":91}],
"2027-06-09":[{"book":19,"start":92,"end":94}],
"2027-06-10":[{"book":19,"start":95,"end":98}],
"2027-06-11":[{"book":19,"start":99,"end":102}],
"2027-06-12":[{"book":19,"start":103,"end":105}],
"2027-06-13":[{"book":19,"start":106,"end":109}],
"2027-06-14":[{"book":19,"start":110,"end":112}],
"2027-06-15":[{"book":19,"start":113,"end":116}],
"2027-06-16":[{"book":19,"start":117,"end":120}],
"2027-06-17":[{"book":19,"start":121,"end":123}],
"2027-06-18":[{"book":19,"start":124,"end":127}],
"2027-06-19":[{"book":19,"start":128,"end":130}],
"2027-06-20":[{"book":19,"start":131,"end":134}],
"2027-06-21":[{"book":19,"start":135,"end":138}],
"2027-06-22":[{"book":19,"start":139,"end":141}],
"2027-06-23":[{"book":19,"start":142,"end":145}],
"2027-06-24":[{"book":19,"start":146,"end":148}],
"2027-06-25":[{"book":19,"start":149,"end":150},{"book":20,"start":1,"end":2}],
"2027-06-26":[{"book":20,"start":3,"end":6}],
"2027-06-27":[{"book":20,"start":7,"end":9}],
"2027-06-28":[{"book":20,"start":10,"end":13}],
"2027-06-29":[{"book":20,"start":14,"end":16}],
"2027-06-30":[{"book":20,"start":17,"end":20}],
"2027-07-01":[{"book":20,"start":21,"end":24}],
"2027-07-02":[{"book":20,"start":25,"end":27}],
"2027-07-03":[{"book":20,"start":28,"end":31}],
"2027-07-04":[{"book":21,"start":1,"end":3}],
"2027-07-05":[{"book":21,"start":4,"end":7}],
"2027-07-06":[{"book":21,"start":8,"end":11}],
"2027-07-07":[{"book":21,"start":12,"end":12},{"book":22,"start":1,"end":2}],
"2027-07-08":[{"book":22,"start":3,"end":6}],
"2027-07-09":[{"book":22,"start":7,"end":8},{"book":23,"start":1,"end":1}],
"2027-07-10":[{"book":23,"start":2,"end":5}],
"2027-07-11":[{"book":23,"start":6,"end":9}],
"2027-07-12":[{"book":23,"start":10,"end":12}],
"2027-07-13":[{"book":23,"start":13,"end":16}],
"2027-07-14":[{"book":23,"start":17,"end":19}],
"2027-07-15":[{"book":23,"start":20,"end":23}],
"2027-07-16":[{"book":23,"start":24,"end":27}],
"2027-07-17":[{"book":23,"start":28,"end":30}],
"2027-07-18":[{"book":23,"start":31,"end":34}],
"2027-07-19":[{"book":23,"start":35,"end":38}],
"2027-07-20":[{"book":23,"start":39,"end":41}],
"2027-07-21":[{"book":23,"start":42,"end":45}],
"2027-07-22":[{"book":23,"start":46,"end":48}],
"2027-07-23":[{"book":23,"start":49,"end":52}],
"2027-07-24":[{"book":23,"start":53,"end":56}],
"2027-07-25":[{"book":23,"start":57,"end":59}],
"2027-07-26":[{"book":23,"start":60,"end":63}],
"2027-07-27":[{"book":23,"start":64,"end":66}],
"2027-07-28":[{"book":24,"start":1,"end":4}],
"2027-07-29":[{"book":24,"start":5,"end":8}],
"2027-07-30":[{"book":24,"start":9,"end":11}],
"2027-07-31":[{"book":24,"start":12,"end":15}],
"2027-08-01":[{"book":24,"start":16,"end":18}],
"2027-08-02":[{"book":24,"start":19,"end":22}],
"2027-08-03":[{"book":24,"start":23,"end":26}],
"2027-08-04":[{"book":24,"start":27,"end":29}],
"2027-08-05":[{"book":24,"start":30,"end":33}],
"2027-08-06":[{"book":24,"start":34,"end":36}],
"2027-08-07":[{"book":24,"start":37,"end":40}],
"2027-08-08":[{"book":24,"start":41,"end":44}],
"2027-08-09":[{"book":24,"start":45,"end":47}],
"2027-08-10":[{"book":24,"start":48,"end":51}],
"2027-08-11":[{"book":24,"start":52,"end":52},{"book":25,"start":1,"end":2}],
"2027-08-12":[{"book":25,"start":3,"end":5},{"book":26,"start":1,"end":1}],
"2027-08-13":[{"book":26,"start":2,"end":5}],
"2027-08-14":[{"book":26,"start":6,"end":8}],
"2027-08-15":[{"book":26,"start":9,"end":12}],
"2027-08-16":[{"book":26,"start":13,"end":15}],
"2027-08-17":[{"book":26,"start":16,"end":19}],
"2027-08-18":[{"book":26,"start":20,"end":23}],
"2027-08-19":[{"book":26,"start":24,"end":26}],
"2027-08-20":[{"book":26,"start":27,"end":30}],
"2027-08-21":[{"book":26,"start":31,"end":33}],
"2027-08-22":[{"book":26,"start":34,"end":37}],
"2027-08-23":[{"book":26,"start":38,"end":41}],
"2027-08-24":[{"book":26,"start":42,"end":44}],
"2027-08-25":[{"book":26,"start":45,"end":48}],
"2027-08-26":[{"book":27,"start":1,"end":3}],
"2027-08-27":[{"book":27,"start":4,"end":7}],
"2027-08-28":[{"book":27,"start":8,"end":11}],
"2027-08-29":[{"book":27,"start":12,"end":12},{"book":28,"start":1,"end":2}],
"2027-08-30":[{"book":28,"start":3,"end":6}],
"2027-08-31":[{"book":28,"start":7,"end":9}],
"2027-09-01":[{"book":28,"start":10,"end":13}],
"2027-09-02":[{"book":28,"start":14,"end":14},{"book":29,"start":1,"end":3}],
"2027-09-03":[{"book":30,"start":1,"end":3}],
"2027-09-04":[{"book":30,"start":4,"end":7}],
"2027-09-05":[{"book":30,"start":8,"end":9},{"book":31,"start":1,"end":1}],
"2027-09-06":[{"book":32,"start":1,"end":4}],
"2027-09-07":[{"book":33,"start":1,"end":4}],
"2027-09-08":[{"book":33,"start":5,"end":7}],
"2027-09-09":[{"book":34,"start":1,"end":3},{"book":35,"start":1,"end":1}],
"2027-09-10":[{"book":35,"start":2,"end":3},{"book":36,"start":1,"end":1}],
"2027-09-11":[{"book":36,"start":2,"end":3},{"book":37,"start":1,"end":2}],
"2027-09-12":[{"book":38,"start":1,"end":4}],
"2027-09-13":[{"book":38,"start":5,"end":7}],
"2027-09-14":[{"book":38,"start":8,"end":11}],
"2027-09-15":[{"book":38,"start":12,"end":14}],
"2027-09-16":[{"book":39,"start":1,"end":4}],
"2027-09-17":[{"book":40,"start":1,"end":4}],
"2027-09-18":[{"book":40,"start":5,"end":7}],
"2027-09-19":[{"book":40,"start":8,"end":11}],
"2027-09-20":[{"book":40,"start":12,"end":14}],
"2027-09-21":[{"book":40,"start":15,"end":18}],
"2027-09-22":[{"book":40,"start":19,"end":22}],
"2027-09-23":[{"book":40,"start":23,"end":25}],
"2027-09-24":[{"book":40,"start":26,"end":28},{"book":41,"start":1,"end":1}],
"2027-09-25":[{"book":41,"start":2,"end":5}],
"2027-09-26":[{"book":41,"start":6,"end":8}],
"2027-09-27":[{"book":41,"start":9,"end":12}],
"2027-09-28":[{"book":41,"start":13,"end":15}],
"2027-09-29":[{"book":41,"start":16,"end":16},{"book":42,"start":1,"end":3}],
"2027-09-30":[{"book":42,"start":4,"end":7}],
"2027-10-01":[{"book":42,"start":8,"end":10}],
"2027-10-02":[{"book":42,"start":11,"end":14}],
"2027-10-03":[{"book":42,"start":15,"end":17}],
"2027-10-04":[{"book":42,"start":18,"end":21}],
"2027-10-05":[{"book":42,"start":22,"end":24},{"book":43,"start":1,"end":1}],
"2027-10-06":[{"book":43,"start":2,"end":4}],
"2027-10-07":[{"book":43,"start":5,"end":8}],
"2027-10-08":[{"book":43,"start":9,"end":11}],
"2027-10-09":[{"book":43,"start":12,"end":15}],
"2027-10-10":[{"book":43,"start":16,"end":19}],
"2027-10-11":[{"book":43,"start":20,"end":21},{"book":44,"start":1,"end":1}],
"2027-10-12":[{"book":44,"start":2,"end":5}],
"2027-10-13":[{"book":44,"start":6,"end":8}],
"2027-10-14":[{"book":44,"start":9,"end":12}],
"2027-10-15":[{"book":44,"start":13,"end":16}],
"2027-10-16":[{"book":44,"start":17,"end":19}],
"2027-10-17":[{"book":44,"start":20,"end":23}],
"2027-10-18":[{"book":44,"start":24,"end":26}],
"2027-10-19":[{"book":44,"start":27,"end":28},{"book":45,"start":1,"end":2}],
"2027-10-20":[{"book":45,"start":3,"end":6}],
"2027-10-21":[{"book":45,"start":7,"end":9}],
"2027-10-22":[{"book":45,"start":10,"end":13}],
"2027-10-23":[{"book":45,"start":14,"end":16}],
"2027-10-24":[{"book":46,"start":1,"end":4}],
"2027-10-25":[{"book":46,"start":5,"end":8}],
"2027-10-26":[{"book":46,"start":9,"end":11}],
"2027-10-27":[{"book":46,"start":12,"end":15}],
"2027-10-28":[{"book":46,"start":16,"end":16},{"book":47,"start":1,"end":2}],
"2027-10-29":[{"book":47,"start":3,"end":6}],
"2027-10-30":[{"book":47,"start":7,"end":10}],
"2027-10-31":[{"book":47,"start":11,"end":13}],
"2027-11-01":[{"book":48,"start":1,"end":4}],
"2027-11-02":[{"book":48,"start":5,"end":6},{"book":49,"start":1,"end":1}],
"2027-11-03":[{"book":49,"start":2,"end":5}],
"2027-11-04":[{"book":49,"start":6,"end":6},{"book":50,"start":1,"end":3}],
"2027-11-05":[{"book":50,"start":4,"end":4},{"book":51,"start":1,"end":2}],
"2027-11-06":[{"book":51,"start":3,"end":4},{"book":52,"start":1,"end":2}],
"2027-11-07":[{"book":52,"start":3,"end":5}],
"2027-11-08":[{"book":53,"start":1,"end":3},{"book":54,"start":1,"end":1}],
"2027-11-09":[{"book":54,"start":2,"end":5}],
"2027-11-10":[{"book":54,"start":6,"end":6},{"book":55,"start":1,"end":2}],
"2027-11-11":[{"book":55,"start":3,"end":4},{"book":56,"start":1,"end":2}],
"2027-11-12":[{"book":56,"start":3,"end":3},{"book":57,"start":1,"end":1},{"book":58,"start":1,"end":1}],
"2027-11-13":[{"book":58,"start":2,"end":5}],
"2027-11-14":[{"book":58,"start":6,"end":9}],
"2027-11-15":[{"book":58,"start":10,"end":12}],
"2027-11-16":[{"book":58,"start":13,"end":13},{"book":59,"start":1,"end":3}],
"2027-11-17":[{"book":59,"start":4,"end":5},{"book":60,"start":1,"end":1}],
"2027-11-18":[{"book":60,"start":2,"end":5}],
"2027-11-19":[{"book":61,"start":1,"end":3},{"book":62,"start":1,"end":1}],
"2027-11-20":[{"book":62,"start":2,"end":4}],
"2027-11-21":[{"book":62,"start":5,"end":5},{"book":63,"start":1,"end":1},{"book":64,"start":1,"end":1},{"book":65,"start":1,"end":1}],
"2027-11-22":[{"book":66,"start":1,"end":3}],
"2027-11-23":[{"book":66,"start":4,"end":7}],
"2027-11-24":[{"book":66,"start":8,"end":11}],
"2027-11-25":[{"book":66,"start":12,"end":14}],
"2027-11-26":[{"book":66,"start":15,"end":18}],
"2027-11-27":[{"book":66,"start":19,"end":22}]}'::jsonb)
on conflict do nothing;

insert into youth.bible_books (id, code, name, size) values
  (1, 'genesis', '창세기', 50),
  (2, 'exodus', '출애굽기', 40),
  (3, 'leviticus', '레위기', 27),
  (4, 'numbers', '민수기', 36),
  (5, 'deuteronomy', '신명기', 34),
  (6, 'joshua', '여호수아', 24),
  (7, 'judges', '사사기', 21),
  (8, 'ruth', '룻기', 4),
  (9, '1samuel', '사무엘상', 31),
  (10, '2samuel', '사무엘하', 24),
  (11, '1kings', '열왕기상', 22),
  (12, '2kings', '열왕기하', 25),
  (13, '1chronicles', '역대상', 29),
  (14, '2chronicles', '역대하', 36),
  (15, 'ezra', '에스라', 10),
  (16, 'nehemiah', '느헤미야', 13),
  (17, 'esther', '에스더', 10),
  (18, 'job', '욥기', 42),
  (19, 'psalms', '시편', 150),
  (20, 'proverbs', '잠언', 31),
  (21, 'ecclesiastes', '전도서', 12),
  (22, 'songofsolomon', '아가', 8),
  (23, 'isaiah', '이사야', 66),
  (24, 'jeremiah', '예레미야', 52),
  (25, 'lamentations', '예레미야애가', 5),
  (26, 'ezekiel', '에스겔', 48),
  (27, 'daniel', '다니엘', 12),
  (28, 'hosea', '호세아', 14),
  (29, 'joel', '요엘', 3),
  (30, 'amos', '아모스', 9),
  (31, 'obadiah', '오바댜', 1),
  (32, 'jonah', '요나', 4),
  (33, 'micah', '미가', 7),
  (34, 'nahum', '나훔', 3),
  (35, 'habakkuk', '하박국', 3),
  (36, 'zephaniah', '스바냐', 3),
  (37, 'haggai', '학개', 2),
  (38, 'zechariah', '스가랴', 14),
  (39, 'malachi', '말라기', 4),
  (40, 'matthew', '마태복음', 28),
  (41, 'mark', '마가복음', 16),
  (42, 'luke', '누가복음', 24),
  (43, 'john', '요한복음', 21),
  (44, 'acts', '사도행전', 28),
  (45, 'romans', '로마서', 16),
  (46, '1corinthians', '고린도전서', 16),
  (47, '2corinthians', '고린도후서', 13),
  (48, 'galatians', '갈라디아서', 6),
  (49, 'ephesians', '에베소서', 6),
  (50, 'philippians', '빌립보서', 4),
  (51, 'colossians', '골로새서', 4),
  (52, '1thessalonians', '데살로니가전서', 5),
  (53, '2thessalonians', '데살로니가후서', 3),
  (54, '1timothy', '디모데전서', 6),
  (55, '2timothy', '디모데후서', 4),
  (56, 'titus', '디도서', 3),
  (57, 'philemon', '빌레몬서', 1),
  (58, 'hebrews', '히브리서', 13),
  (59, 'james', '야고보서', 5),
  (60, '1peter', '베드로전서', 5),
  (61, '2peter', '베드로후서', 3),
  (62, '1john', '요한일서', 5),
  (63, '2john', '요한이서', 1),
  (64, '3john', '요한삼서', 1),
  (65, 'jude', '유다서', 1),
  (66, 'revelation', '요한계시록', 22);

insert into youth.bible_chapters (book_id, chapter)
select id, generate_series(1, size) from youth.bible_books;

do $check$
begin
  if (select count(*) from youth.bible_books) <> 66
     or (select count(*) from youth.bible_chapters) <> 1189 then
    raise exception '성경 목록을 확인하세요. 66권 1,189장이 필요합니다.';
  end if;
end;
$check$;
commit;

-- 예상 결과는 66 / 1189 / true입니다.
select (select count(*) from youth.bible_books) as books,
       (select count(*) from youth.bible_chapters) as chapters,
       has_column_privilege('youth_app', 'youth.reading_events', 'reflection', 'SELECT') as reflection_ready;
