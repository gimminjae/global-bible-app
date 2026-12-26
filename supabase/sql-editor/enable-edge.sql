-- 구리교회 교회학교 중고등부 성경읽기 · npm run db:sql
-- 기존 DB의 연결 권한만 설정합니다. 회원과 읽기 기록은 변경하지 않습니다.
begin;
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
set local role youth_app;
select current_user as db_role, count(*) as chapters from youth.bible_chapters;
commit;
