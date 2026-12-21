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
