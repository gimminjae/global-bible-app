-- 구리교회 교회학교 중고등부 성경읽기 · npm run db:sql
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

-- Keep one range row even when the same chapters were read multiple times.
-- Existing rows, yearly totals and per-chapter balances already use signed delta.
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
