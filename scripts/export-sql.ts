import {
  youthSchema,
  youthSeed,
  readingRanges,
  readingRepeats,
  missionComments,
  avatarWardrobe,
  avatarRecovery,
  planSuperAdmins,
} from "./youth-schema";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { books } from "../src/domain/common";

// SQL Editor exports reuse the migrations and the same 66 books as db:setup.
const migration = (name: string) =>
  readFileSync("supabase/migrations/" + name, "utf8").trim();
const base = migration("20261221094823_youth_reading.sql");
const reflections = migration("20261221103724_reading_reflections.sql");
const edgeRole = migration("20261222131254_edge_runtime_role.sql");
const totals = migration("20261223015000_reading_totals.sql");
const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const catalog = books
  .map(({ id, code, name, size }) =>
    [id, literal(code), literal(name), size].join(", "),
  )
  .join("),\n  (");

const out = "supabase/sql-editor";
mkdirSync(out, { recursive: true });
const write = (file: string, sql: string) =>
  writeFileSync(
    out + "/" + file,
    "-- 구리청년 성경읽기 · npm run db:sql\n" + sql.trim() + "\n",
  );

write(
  "enable-edge.sql",
  `
-- 기존 DB의 연결 권한만 설정합니다. 회원과 읽기 기록은 변경하지 않습니다.
begin;
${edgeRole}
set local role youth_app;
select current_user as db_role, count(*) as chapters from youth.bible_chapters;
commit;
`,
);

write(
  "add-reflections.sql",
  `
-- 기존 프로젝트 전용. youth.reading_events가 있는 DB에서 실행하세요.
-- 기존 읽기와 묵상은 유지됩니다. 묵상을 작성하지 않은 기록은 NULL입니다.
begin;
set local lock_timeout = '5s';

${reflections}

commit;

-- 예상 결과는 reflection / text / YES입니다. 개인 묵상 본문은 조회하지 않습니다.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'youth' and table_name = 'reading_events'
  and column_name = 'reflection';
`,
);

write(
  "add-reading-totals.sql",
  `
-- 기존 DB의 읽기 기록으로 연간 집계표를 채우고 자동 갱신합니다.
begin;
do $install$
begin
 if to_regclass('youth.reading_chapter_counts') is null then
   execute $legacy$
${totals}
$legacy$;
 else
   perform pg_advisory_xact_lock(734210);
   perform youth.refresh_readers(null);
 end if;
end
$install$;
commit;
`,
);

write(
  "reading-ranges.sql",
  `-- 청년회 전용. 기존 청년회 읽기표 및 월별 집계가 있는 DB에 한 번 실행합니다.
begin;
${readingRanges.trim()}
commit;`,
);

write(
  "reading-repeats.sql",
  `-- 범위 저장 방식이 적용된 청년회 DB 전용입니다. 기존 이력은 유지합니다.
begin;
${readingRepeats.trim()}
commit;`,
);

write(
  "mission-comments.sql",
  `-- 청년회 전용. 기존 개인 묵상과 읽기 기록은 변경하지 않습니다.
begin;
${missionComments.trim()}
commit;`,
);

write(
  "avatar-wardrobe.sql",
  `-- 청년회 전용. 기존 읽기 및 댓글 데이터는 그대로 유지합니다.
begin;
${avatarWardrobe.trim()}
commit;`,
);

write(
  "plan-super-admins.sql",
  `-- 기존 관리자 한 명만 슈퍼 관리자로 지정합니다. 기존 계획은 유지됩니다.
begin;
${planSuperAdmins.trim()}
select count(*) as super_admins from youth.super_admins;
commit;`,
);

write(
  "avatar-recovery.sql",
  `-- 기존 아바타와 구매 내역은 유지합니다. 포인트 차감에 따른 회수와 재구매를 지원합니다.
begin;
${avatarRecovery.trim()}
commit;`,
);

write(
  "new-project.sql",
  `
-- 신규 프로젝트 전용. youth 스키마와 youth_app 역할이 없는 DB에서 한 번 실행하세요.
-- 묵상 기능이 포함되어 있습니다. 비밀번호와 예시 회원은 이 파일에 넣지 않습니다.
-- 실행 후 .env.local을 설정하고 npm run db:setup으로 서버 계정과 첫 관리자를 활성화하세요.
begin;
set local lock_timeout = '5s';

${base}

${reflections}

${edgeRole}

${totals}

${youthSchema}
${readingRanges}
${readingRepeats}
${missionComments}
${avatarWardrobe}
${planSuperAdmins}
${avatarRecovery}
${youthSeed}

insert into youth.bible_books (id, code, name, size) values
  (${catalog});

insert into youth.bible_chapters (book_id, chapter)
select id, generate_series(1, size) from youth.bible_books;

do $check$
begin
  if (select count(*) from youth.bible_books) <> 66
     or (select count(*) from youth.bible_chapters) <> 1189 then
    raise exception '성경 목록을 확인하세요. 66권 1,189장이 필요합니다.';
  end if;
end;
$check$;
commit;

-- 예상 결과는 66 / 1189 / true입니다.
select (select count(*) from youth.bible_books) as books,
       (select count(*) from youth.bible_chapters) as chapters,
       has_column_privilege('youth_app', 'youth.reading_events', 'reflection', 'SELECT') as reflection_ready;
`,
);
