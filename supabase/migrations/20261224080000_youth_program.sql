-- Youth-only project. Keep the existing yearly progress counters separate.
set local search_path = youth, pg_catalog;
insert into departments(name,color) values
 ('기쁨부','#147b70'),('동행부','#5879be'),('열매부','#bf7343')
on conflict(name) do nothing;

create table reading_plans (
 year int not null references reading_years,
 department_id uuid references departments,
 title text not null check(length(title) between 1 and 60),
 days jsonb not null check(jsonb_typeof(days)='object'),
 version uuid primary key default gen_random_uuid(),
 updated_by uuid references members,
 updated_at timestamptz not null default now(),
 unique nulls not distinct (year,department_id)
);
create table monthly_readers (
 period date check(extract(day from period)=1),
 member_id uuid references members,
 department_id uuid references departments,
 included boolean not null,
 total int not null default 0 check(total>=0),
 primary key(period,member_id)
);
create index month_department on monthly_readers(period,department_id) where included;
create function youth.assign_months() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   insert into youth.monthly_readers(period,member_id,department_id,included)
   select make_date(new.year,n,1),new.member_id,new.ranking_department_id,new.included
   from generate_series(1,12) n;
 else
   -- A transfer never rewrites this month's team or a historical result.
   update youth.monthly_readers r set included=new.included,
     department_id=case when r.period>date_trunc('month',now() at time zone 'Asia/Seoul')::date
       then new.ranking_department_id else r.department_id end
   where r.member_id=new.member_id
     and r.period between make_date(new.year,1,1) and make_date(new.year,12,1);
 end if;
 return null;
end $$;
create trigger assign_reader_months after insert or update of included,ranking_department_id
 on member_reading_years for each row execute function youth.assign_months();

insert into monthly_readers(period,member_id,department_id,included,total)
 select make_date(p.year,n,1),p.member_id,p.ranking_department_id,p.included,coalesce(e.total,0)
 from member_reading_years p cross join generate_series(1,12) n
 left join (
   select s.member_id,s.year,extract(month from read_date) m,count(*) total
   from reading_sheets s join reading_events r on r.sheet_id=s.id
   where voided_at is null group by 1,2,3
 ) e on e.member_id=p.member_id and e.year=p.year and e.m=n;

-- Apply deltas once per affected person and month, including both sides of a correction.
create function youth.monthly_delta() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 changes text;
 r record;
begin
 if tg_op<>'DELETE' then
   changes := 'select sheet_id,read_date,1 delta from new_rows where voided_at is null';
 end if;
 if tg_op<>'INSERT' then
   changes := concat_ws(' union all ',changes,'select sheet_id,read_date,-1 delta from old_rows where voided_at is null');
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
create trigger monthly_insert after insert on reading_events referencing new table as new_rows
 for each statement execute function youth.monthly_delta();
create trigger monthly_update after update on reading_events referencing old table as old_rows new table as new_rows
 for each statement execute function youth.monthly_delta();
create trigger monthly_delete after delete on reading_events referencing old table as old_rows
 for each statement execute function youth.monthly_delta();

revoke all on function youth.assign_months(),youth.monthly_delta() from public,youth_app;
grant select on youth.monthly_readers to youth_app;
grant select,insert,update,delete on youth.reading_plans to youth_app;
