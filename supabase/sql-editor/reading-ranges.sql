-- 구리청년 성경읽기 · npm run db:sql
-- 청년회 전용. 기존 청년회 읽기표 및 월별 집계가 있는 DB에 한 번 실행합니다.
begin;
-- One immutable row per contiguous passage. Run in a transaction, before the new API.
set local lock_timeout = '6s';
set local search_path = pg_catalog, youth, pg_temp;
select pg_advisory_xact_lock(734210);
lock table youth.reading_events in access exclusive mode;

-- Do not merge separate submissions, notes, dates, actors or legacy voids.
-- Keep the first event ID and item index so audit links still resolve.
create temporary table old_passages on commit drop as
select sheet_id,year,book_id,chapter,read_date,recorded_by,mutation_id,reflection
from youth.reading_events where voided_at is null;

alter table youth.reading_events
 add column end_chapter smallint,
 add column delta integer not null default 1,
 add foreign key (book_id,end_chapter) references youth.bible_chapters,
 add check (end_chapter >= chapter),
 add check (delta=1 or (delta<0 and delta >= -1000000 and reflection is null));

-- Skip re-counting intermediate rows during compaction. The two-way check below
-- must succeed before any application can see the new representation.
alter table youth.reading_events disable trigger totals_after_update;
alter table youth.reading_events disable trigger totals_after_delete;
alter table youth.reading_events disable trigger monthly_update;
alter table youth.reading_events disable trigger monthly_delete;

create temporary table compact_ranges on commit drop as
with numbered as (
 select id,mutation_id,sheet_id,book_id,read_date,recorded_by,reflection,chapter,
        chapter - row_number() over (
          partition by mutation_id,sheet_id,book_id,read_date,recorded_by,reflection
          order by chapter,item_index) as island
 from youth.reading_events where mutation_id is not null and voided_at is null
)
select (array_agg(id order by chapter))[1] as keep_id,
       (array_agg(id order by chapter))[2:] as merged_ids,max(chapter) as last_chapter
from numbered
group by mutation_id,sheet_id,book_id,read_date,recorded_by,reflection,island
having count(*)>1 and count(*)=max(chapter)-min(chapter)+1 and count(distinct chapter)=count(*);

delete from youth.reading_events e where e.id in (select unnest(merged_ids) from compact_ranges);
update youth.reading_events e set end_chapter=c.last_chapter from compact_ranges c where e.id=c.keep_id;
update youth.reading_events set end_chapter=chapter where end_chapter is null;
alter table youth.reading_events alter column end_chapter set not null;
alter table youth.reading_events enable trigger totals_after_update;
alter table youth.reading_events enable trigger totals_after_delete;
alter table youth.reading_events enable trigger monthly_update;
alter table youth.reading_events enable trigger monthly_delete;

do $verify$
begin
 if exists (
   with expanded as (
     select sheet_id,year,book_id,n as chapter,read_date,recorded_by,mutation_id,reflection
     from youth.reading_events e cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
     where voided_at is null
   )
   (table old_passages except all table expanded)
   union all
   (table expanded except all table old_passages)
 ) then raise exception '읽기 범위 전환 검증 실패'; end if;
end
$verify$;

-- Older single-chapter imports omit the upper bound.
create function youth.single_chapter_default() returns trigger
language plpgsql set search_path='' as $$
begin
 new.end_chapter:=new.chapter;
 return new;
end $$;
create trigger single_chapter_default before insert on youth.reading_events
 for each row when (new.end_chapter is null) execute function youth.single_chapter_default();
revoke all on function youth.single_chapter_default() from public,youth_app;
revoke update,delete on youth.reading_events from youth_app;

-- Derived, not persisted. A zero balance no longer completes a chapter.
create view youth.reading_chapter_counts with (security_invoker=true) as
 select e.sheet_id,e.book_id,n as chapter,sum(e.delta)::int as times
 from youth.reading_events e cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
 where e.voided_at is null
 group by e.sheet_id,e.book_id,n having sum(e.delta)>0;
revoke all on youth.reading_chapter_counts from public;
grant select on youth.reading_chapter_counts to youth_app;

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
      -- Restrict to this member before expanding ranges, including on a bulk import.
      with mine as materialized (
        select e.book_id,e.chapter,e.end_chapter,e.delta
        from youth.reading_sheets s join youth.reading_events e on e.sheet_id=s.id
        where s.member_id=r.member_id and s.year=r.year and e.voided_at is null
      )
      select e.book_id,n,sum(e.delta) times from mine e
      cross join lateral generate_series(e.chapter::int,e.end_chapter::int) n
      group by e.book_id,n having sum(e.delta)>0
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

create or replace function youth.monthly_delta() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 changes text;
 r record;
begin
 if tg_op<>'DELETE' then
   changes := 'select sheet_id,read_date,(end_chapter-chapter+1)*delta as delta from new_rows where voided_at is null';
 end if;
 if tg_op<>'INSERT' then
   changes := concat_ws(' union all ',changes,'select sheet_id,read_date,-(end_chapter-chapter+1)*delta as delta from old_rows where voided_at is null');
 end if;
 for r in execute
   'select date_trunc(''month'',e.read_date::timestamp)::date period,s.member_id,sum(delta) delta
    from (' || changes || ') e join youth.reading_sheets s on s.id=e.sheet_id
    group by 1,2 order by 1,2'
 loop
   update youth.monthly_readers set total=total+r.delta where period=r.period and member_id=r.member_id;
   if not found then raise exception 'missing monthly membership'; end if;
 end loop;
 return null;
end $$;
commit;
