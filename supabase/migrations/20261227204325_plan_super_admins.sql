-- Privileged assignment is separate from the editable members.admin flag.
set local lock_timeout = '6s';
select pg_advisory_xact_lock(734210);
do $bootstrap$
begin
  if to_regclass('youth.super_admins') is null then
    create table youth.super_admins (
      member_id uuid primary key references youth.members(id)
    );
    -- Only bootstrap a unique existing administrator, never promote later admins on re-run.
    insert into youth.super_admins(member_id)
    select id from youth.members
    where active and admin and (select count(*) from youth.members where admin)=1;
  end if;
end
$bootstrap$;

alter table youth.super_admins enable row level security;
revoke all on youth.super_admins from public, youth_app;
grant select on youth.super_admins to youth_app;
drop policy if exists super_admin_lookup on youth.super_admins;
create policy super_admin_lookup on youth.super_admins for select to youth_app using (true);
