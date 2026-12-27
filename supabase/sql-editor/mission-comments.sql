-- 구리청년 성경읽기 · npm run db:sql
-- 청년회 전용. 기존 개인 묵상과 읽기 기록은 변경하지 않습니다.
begin;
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
commit;
