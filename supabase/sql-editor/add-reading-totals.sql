-- 구리교회 교회학교 중고등부 성경읽기 · npm run db:sql
-- 기존 DB의 읽기 기록으로 연간 집계표를 채우고 자동 갱신합니다.
begin;
do $install$
begin
 if to_regclass('youth.reading_chapter_counts') is null then
   execute $legacy$
-- Run in one transaction. Keep existing writes out only while installing and backfilling.
set local lock_timeout = '5s';
lock table youth.member_reading_years, youth.reading_events in share row exclusive mode;

create table if not exists youth.member_reading_totals (
  member_id uuid not null, year integer not null,
  count integer not null, total integer not null, ot integer not null, rounds integer not null,
  primary key (member_id,year),
  foreign key (member_id,year) references youth.member_reading_years on delete cascade
);
create table if not exists youth.department_reading_totals (
  department_id uuid references youth.departments on delete cascade,
  year integer references youth.reading_years on delete cascade,
  size integer not null, count integer not null, total integer not null,
  participants integer not null, finished integer not null,
  primary key (department_id,year)
);
revoke all on youth.member_reading_totals,youth.department_reading_totals from public;
grant select on youth.member_reading_totals,youth.department_reading_totals to youth_app;

-- Serialize members in the same department before taking the aggregate snapshot.
create or replace function youth.refresh_team(d uuid, y integer) returns void
language plpgsql set search_path = '' as $$
begin
  if d is null then return; end if;
  perform 1 from youth.departments where id=d for no key update;
  insert into youth.department_reading_totals(department_id,year,size,count,total,participants,finished)
  select d,y,count(*),coalesce(sum(t.count),0),coalesce(sum(t.total),0),
         count(*) filter(where t.count>0),count(*) filter(where t.count=1189)
  from youth.member_reading_years p left join youth.member_reading_totals t using(member_id,year)
  where p.year=y and p.included and p.ranking_department_id=d
  having count(*)>0
  on conflict(department_id,year) do update set
    size=excluded.size,count=excluded.count,total=excluded.total,
    participants=excluded.participants,finished=excluded.finished;
  if not found then
    delete from youth.department_reading_totals where department_id=d and year=y;
  end if;
end $$;

-- NULL is the installation/rebuild path. A normal batch only visits touched member-years.
create or replace function youth.refresh_readers(ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  if cardinality(ids)=0 then return; end if;
  for r in
    select p.member_id,p.year from youth.member_reading_years p
    where ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids))
    order by p.member_id,p.year for no key update
  loop
    insert into youth.member_reading_totals(member_id,year,count,total,ot,rounds)
    select r.member_id,r.year,count(*),coalesce(sum(times),0),
           count(*) filter(where book_id<=39),case when count(*)=1189 then min(times) else 0 end
    from (
      select e.book_id,e.chapter,count(*) times
      from youth.reading_sheets s join youth.reading_events e on e.sheet_id=s.id
      where s.member_id=r.member_id and s.year=r.year and e.voided_at is null
      group by e.book_id,e.chapter
    ) chapters
    on conflict(member_id,year) do update set
      count=excluded.count,total=excluded.total,ot=excluded.ot,rounds=excluded.rounds;
  end loop;
  for r in
    select distinct p.ranking_department_id,p.year from youth.member_reading_years p
    where p.ranking_department_id is not null and (ids is null or (p.member_id,p.year) in
      (select s.member_id,s.year from youth.reading_sheets s where s.id=any(ids)))
    order by 1,2
  loop
    perform youth.refresh_team(r.ranking_department_id,r.year);
  end loop;
end $$;

-- Transition tables make 1,189 inserted chapters one refresh per member, not per chapter.
create or replace function youth.reading_totals_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  if tg_op='INSERT' then
    ids:=array(select distinct sheet_id from new_rows);
  elsif tg_op='DELETE' then
    ids:=array(select distinct sheet_id from old_rows);
  else
    ids:=array(select sheet_id from old_rows union select sheet_id from new_rows);
  end if;
  perform youth.refresh_readers(ids);
  return null;
end $$;
create or replace function youth.reading_membership_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into youth.member_reading_totals values(new.member_id,new.year,0,0,0,0)
      on conflict do nothing;
  end if;
  if tg_op='DELETE' or (tg_op='UPDATE' and old.ranking_department_id is distinct from new.ranking_department_id) then
    perform youth.refresh_team(old.ranking_department_id,old.year);
  end if;
  if tg_op<>'DELETE' then
    perform youth.refresh_team(new.ranking_department_id,new.year);
  end if;
  return null;
end $$;
revoke all on function youth.refresh_team(uuid,integer),youth.refresh_readers(uuid[]),
  youth.reading_totals_changed(),youth.reading_membership_changed() from public, youth_app;

create or replace trigger totals_after_insert after insert on youth.reading_events
  referencing new table as new_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_update after update on youth.reading_events
  referencing old table as old_rows new table as new_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_delete after delete on youth.reading_events
  referencing old table as old_rows for each statement execute function youth.reading_totals_changed();
create or replace trigger totals_after_membership after insert or delete or update of included,ranking_department_id
  on youth.member_reading_years for each row execute function youth.reading_membership_changed();

select youth.refresh_readers(null);

-- Validate against the original events before committing the backfill.
do $verify$
declare diff record;
begin
  with chapters as (
    select s.member_id,s.year,e.book_id,e.chapter,count(*) times
    from youth.reading_sheets s join youth.reading_events e on s.id=e.sheet_id
    where e.voided_at is null group by 1,2,3,4
  ), people as (
    select p.member_id,p.year,count(c.chapter) count,coalesce(sum(c.times),0) total,
           count(*) filter(where c.book_id<=39) ot,
           case when count(c.chapter)=1189 then min(c.times) else 0 end rounds
    from youth.member_reading_years p left join chapters c using(member_id,year)
    group by 1,2
  ), teams as (
    select p.ranking_department_id department_id,p.year,count(*) size,sum(a.count) count,
           sum(a.total) total,count(*) filter(where a.count>0) participants,
           count(*) filter(where a.count=1189) finished
    from youth.member_reading_years p join people a using(member_id,year)
    where p.included and p.ranking_department_id is not null group by 1,2
  )
  select
   (select count(*) from people a full join youth.member_reading_totals b using(member_id,year)
     where (a.count,a.total,a.ot,a.rounds) is distinct from (b.count,b.total,b.ot,b.rounds)) member_errors,
   (select count(*) from teams a full join youth.department_reading_totals b using(department_id,year)
     where (a.size,a.count,a.total,a.participants,a.finished)
       is distinct from (b.size,b.count,b.total,b.participants,b.finished)) team_errors into diff;
  if diff.member_errors<>0 or diff.team_errors<>0 then
    raise exception '읽기 기록과 집계가 일치하지 않습니다.';
  end if;
end $verify$;
$legacy$;
 else
   perform pg_advisory_xact_lock(734210);
   perform youth.refresh_readers(null);
 end if;
end
$install$;
commit;
