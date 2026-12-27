-- 구리청년 성경읽기 · npm run db:sql
-- 청년회 전용. 기존 읽기 및 댓글 데이터는 그대로 유지합니다.
begin;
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
commit;
