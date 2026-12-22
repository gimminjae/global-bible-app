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
