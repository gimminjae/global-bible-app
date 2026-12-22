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
