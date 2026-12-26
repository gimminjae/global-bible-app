-- 구리교회 교회학교 중고등부 성경읽기 · npm run db:sql
-- 기존 프로젝트 전용. youth.reading_events가 있는 DB에서 실행하세요.
-- 기존 읽기와 묵상은 유지됩니다. 묵상을 작성하지 않은 기록은 NULL입니다.
begin;
set local lock_timeout = '5s';

-- A reread can have its own reflection, even on the same day and sheet.
alter table youth.reading_events
  add column if not exists reflection text
  check (char_length(reflection) between 1 and 2000);

commit;

-- 예상 결과는 reflection / text / YES입니다. 개인 묵상 본문은 조회하지 않습니다.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'youth' and table_name = 'reading_events'
  and column_name = 'reflection';
