-- Retain prior purchases. Only active items count toward ownership and spending.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
alter table youth.avatar_purchases add column if not exists revoked_at timestamptz;
-- Allow revocation and repurchase, never a change of owner or item.
grant update (revoked_at, cost, purchased_at) on youth.avatar_purchases to youth_app;
