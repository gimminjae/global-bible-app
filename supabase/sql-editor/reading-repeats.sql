-- 구리교회 교회학교 중고등부 성경읽기 · npm run db:sql
-- 범위 저장 방식이 적용된 중고등부 DB 전용입니다. 기존 이력은 유지합니다.
begin;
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
commit;
