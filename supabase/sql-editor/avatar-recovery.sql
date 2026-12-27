-- 구리청년 성경읽기 · npm run db:sql
-- 기존 아바타와 구매 내역은 유지합니다. 포인트 차감에 따른 회수와 재구매를 지원합니다.
begin;
-- Retain prior purchases. Only active items count toward ownership and spending.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
alter table youth.avatar_purchases add column if not exists revoked_at timestamptz;
-- Allow revocation and repurchase, never a change of owner or item.
grant update (revoked_at, cost, purchased_at) on youth.avatar_purchases to youth_app;
commit;
