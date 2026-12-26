# 구리교회 교회학교 중고등부 성경읽기

[교회학교 중고등부](https://guri-ch-school.netlify.app/)의 연간 성경읽기표와 개인·부서별 현황을 관리하는 Next.js 앱입니다. 위바이블의 66권 목록과 장별 횟수, 파란색 진행률 표시, 공동 순위 방식을 반영했습니다. 회원 한 명은 같은 연도에도 여러 읽기표를 가질 수 있습니다.

운영 사이트는 `school` 브랜치에서 배포합니다. Supabase의 `youth` 스키마와 `youth-api` 함수는 기존 연결을 유지하기 위한 내부 이름입니다.

## 바로 실행하기

Node.js 22.14 이상과 npm을 사용합니다. 로컬 계정과 데이터는 개발용 PostgreSQL과 S3 호환 저장소에만 생깁니다. 처음 실행할 때 패키지 설치 스크립트가 플랫폼에 맞는 PostgreSQL 실행 파일을 준비합니다.

```sh
npm ci
npm run local
```

[로컬 앱](http://127.0.0.1:3210)에서 **예시 데이터로 둘러보기**를 누르면 관리자로 로그인합니다. 다른 역할은 아래 이름과 공통 예시 비밀번호 `reading1234`로 확인할 수 있습니다.

| 이름 | 역할 | 확인할 작업 |
| --- | --- | --- |
| 김민재 | 전체 관리자 | 부서 생성, 회원 등록, 임원 지정, 집계 조정, 연도 마감 |
| 이은혜 | 소망부 임원 | 부서 → 소망부 → 현재 소속 회원 → 강도윤 → 읽기표 선택 → 사유 입력 |
| 강도윤 | 소망부 회원 | 내 읽기표 → 읽기표 추가 → 여러 장 기록, 반복 입력 및 차감 |

로컬 앱은 127.0.0.1의 3210, 54379, 4579 포트를 사용합니다. 브라우저에서 `http://127.0.0.1:3210` 또는 `http://localhost:3210`으로 접속할 수 있습니다. 두 주소는 로그인 쿠키가 서로 분리되므로 접속 주소를 바꾸면 다시 로그인합니다. Ctrl+C로 중지합니다. `.local/`에 보관된 DB와 사진은 다음 실행 때도 유지됩니다. 가입자 명단이나 실제 AWS 설정을 사용하지 않고 시도할 수 있습니다.

## 사용 방법

- 홈의 **읽기 기록하기**에서 기본 표를 열거나 내 읽기표에서 새 표를 만듭니다. 읽은 날짜를 고르고 장 번호를 누르면 누를 때마다 읽은 횟수가 1씩 늘어납니다. 같은 번호를 세 번 누르고 **−**를 한 번 누르면 2회 추가됩니다. **범위 선택**에서 시작 장과 마지막 장을 지정해 추가할 수 있습니다. 범위가 겹쳐도 한 번만 선택됩니다.
- 구약과 신약을 오가며 여러 권을 선택할 수 있습니다. **묵상 내용 (선택)**에 책마다 최대 2,000자까지 적을 수 있습니다. 같은 책에서 선택한 장에는 같은 묵상이 남습니다. 장을 선택하지 않은 책의 묵상은 화면에만 남습니다.
- **읽기 기록**은 조회 전용입니다. 같은 표, 날짜, 책에서 추가 횟수가 같은 연속 범위는 한 행으로 표시합니다. 창세기 1–3장을 각각 두 번씩 누르면 ‘창세기 1–3장 · 2회’ 한 행으로 저장되고 총 6장으로 집계됩니다. 창세기 1·2·3·5장을 한 번에 기록하면 창세기 1–3장과 5장으로 나뉩니다.
- 장 번호 아래의 **−** 버튼을 누르면 횟수가 1씩 줄어듭니다. 저장 전에는 먼저 추가분을 줄이고, 추가분이 없으면 최근에 읽은 날짜부터 차감합니다. 저장한 기록은 원래 범위와 묵상을 보존하고 차감 이력을 따로 남깁니다. 횟수가 0이면 더 줄일 수 없습니다. 저장 전에는 장 번호를 눌러 차감을 되돌릴 수 있습니다.
- 읽기표 추가, 이름 변경, 보관과 복원도 변경 목록에 모입니다. 새 읽기표에 바로 장과 묵상을 입력할 수 있습니다. 보관한 읽기표는 집계에 계속 포함되며 복원해야 다시 입력할 수 있습니다.
- 같은 회원·연도 안에서 여러 읽기표를 오가며 추가와 차감을 준비할 수 있습니다. 하단의 변경 개수를 누르면 읽기표별로 내용을 확인하고 해당 화면으로 이동할 수 있습니다. **초기화**는 저장 전의 변경과 묵상을 모두 지웁니다. 임시 내용은 브라우저 메모리에만 남으므로 화면을 새로 열거나 다른 메뉴로 나가기 전에 저장해 주세요.
- **한 번에 저장**을 누르면 변경 목록과 이력이 한 요청으로 함께 저장되고 진행률과 횟수가 갱신됩니다. 이미 읽은 장을 다시 선택해 저장하면 횟수가 늘어납니다. 임원 대리 입력과 마감 연도의 관리자 정정은 최종 저장 때 사유를 한 번만 입력합니다. 오류가 발생하면 입력 내용을 확인하고 다시 저장할 수 있습니다.
- **내 정보 → 변경 이력**에서도 현재 남아 있는 묵상을 확인하고 페이지 안에서 검색할 수 있습니다. 묵상은 앱에서 본인만 읽고 쓸 수 있습니다. 임원과 관리자가 다른 회원의 횟수를 차감해도 글은 유지되며 공용 변경 이력에는 본문이 들어가지 않습니다.
- 순위에서 개인과 부서를 전환합니다. 한 사람이 두 표에 창세기 1장을 기록하면 진행률은 1장, 총 읽기량은 2장입니다. 모든 장의 읽기 횟수 중 최솟값이 통독 횟수입니다. 동률은 1, 1, 2위로 표시합니다.
- 부서 평균은 회원별 고유 장 수 합계를 집계 인원 × 1,189로 나눕니다. 미기록 회원도 분모에 포함합니다. 집계 제외는 개인의 읽기 기록을 변경하지 않습니다.
- 임원은 현재 소속 부서 회원에게만 대리 입력할 수 있습니다. 다른 사람의 표를 변경할 때와 마감된 연도에 관리자 정정을 할 때 사유를 남깁니다. 본인 기록 변경은 내 정보에서, 전체 변경 이력은 관리에서 확인합니다.
- 관리 → 회원에서 표시 이름과 로그인 이름을 구분합니다. 동명이인은 로그인 이름만 다르게 지정합니다. 임시 비밀번호로 접속하면 먼저 비밀번호를 바꿉니다. 소속 변경 시 기존 임원 권한이 해제되므로 새 부서 임원 지정은 별도로 저장합니다.
- 현재 소속을 바꿔도 연도별 집계 부서는 유지됩니다. 관리 → 회원 → 연간 집계에서 필요할 때만 변경합니다. 관리 → 연도에서 새로운 연도를 열면 해당 연도의 참여자와 기본 읽기표가 생깁니다.

## 화면 조회와 집계

- 로그인 응답에 홈이 포함됩니다. 각 화면은 `/api/home`, `/api/reading`, `/api/rankings`, `/api/departments`, `/api/profile`, `/api/admin`에서 필요한 데이터만 조회합니다. 이전 버전에서 열어 둔 화면은 기존 `/api/state`를 계속 사용할 수 있습니다.
- 같은 로그인 안에서 최근 24개 화면을 30초 동안 메모리에 보관합니다. 회원, 연도, 대상 읽기표와 이력 페이지를 구분합니다. 저장하거나 로그아웃하면 캐시를 비웁니다. 하단의 시각을 누르면 즉시 다시 조회합니다.
- `/api/change?screen=reading`은 저장과 같은 트랜잭션에서 최신 읽기표, 장별 횟수와 기록을 반환합니다. 응답 유실 시 동일한 요청 번호로 재시도할 수 있습니다. 요청 처리 결과를 기록하는 테이블에는 묵상이 포함된 화면 응답을 저장하지 않습니다.
- `reading_events`의 `chapter`와 `end_chapter`는 양 끝 장을 포함합니다. `delta`에는 추가 횟수를 양수로, 차감 횟수를 음수로 기록합니다. `reading_chapter_counts`는 범위를 장별로 펼쳐 남은 횟수만 조회합니다. 이전 버전의 수정·취소 요청은 거절합니다.
- `member_reading_totals`와 `department_reading_totals`에는 개인별·부서별 연간 집계가 저장됩니다. 기록 추가·차감과 집계 부서 변경 시 트리거가 같은 트랜잭션에서 갱신합니다. 순위는 집계값으로 계산하며 묵상은 집계표에 포함되지 않습니다.

## 환경변수

웹앱과 실행 스크립트에서 직접 설정하는 이름은 모두 `NEXT_PUBLIC_`으로 시작합니다. [예시 파일](.env.example)을 참고해 프로젝트 루트의 `.env` 또는 `.env.local`에 입력하세요. 기존 설정을 옮길 때는 접두사가 없는 이름에만 한 번 붙입니다. Supabase가 함수에 제공하는 `SUPABASE_DB_URL`, `SUPABASE_PUBLISHABLE_KEYS` 등 플랫폼 기본 변수 이름은 그대로 사용합니다.

[Next.js의 환경변수 처리 방식](https://nextjs.org/docs/app/guides/environment-variables#bundling-environment-variables-for-the-browser)에 따라 이 접두사가 붙은 값은 브라우저 코드에 포함될 수 있습니다. DB 접속 정보, 초기 관리자 암호와 AWS 키는 서버에서만 읽고, 클라이언트 컴포넌트에서 참조하거나 화면에 전달하지 마세요. `npm run build`는 브라우저용 파일에서 해당 변수 이름과 설정값을 검사합니다.

## Supabase 연결

웹앱은 다음 두 환경변수가 있으면 Supabase Edge Function `youth-api`를 사용합니다. 프로젝트 루트의 `.env.local` 또는 `.env`에 값을 입력합니다. URL에서 역슬래시를 제외하고, 운영 환경에서는 `NEXT_PUBLIC_APP_ORIGIN`도 실제 앱 주소로 지정하세요.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

### 이미 읽기표를 설치한 프로젝트

기존 설치에 집계표가 없다면 먼저 SQL Editor에서 [add-reading-totals.sql](supabase/sql-editor/add-reading-totals.sql)을 실행하세요. 원본 기록으로 연간 합계를 검산하며 불일치 시 전체 적용이 취소됩니다. 기존 DB에는 아래 표에 따라 범위 저장과 반복 횟수 SQL도 순서대로 적용하세요. 그다음 프로젝트에 배포 권한이 있는 계정으로 로그인한 뒤 함수를 배포합니다. 아래 명령은 현재 설정된 Supabase URL에서 대상 프로젝트를 결정합니다.

```sh
npx supabase login
npm run supabase:deploy
npm run dev
```

배포 명령은 [역할 전환 SQL](supabase/sql-editor/enable-edge.sql)로 `postgres`가 `youth_app` 권한으로 전환할 수 있게 설정하고, 함수 하나를 빌드·배포한 뒤 읽기 전용으로 DB 연결을 확인합니다. 기존 회원과 기록은 유지됩니다. 배포 후 DB 연결만 다시 확인하려면 `npm run supabase:check`를 실행하세요. 함수에 포함되는 서버 로직을 바꾸면 재배포합니다.

Next.js는 [공개 키를 apikey 헤더](https://supabase.com/docs/guides/functions/auth-headers)에 넣어 함수를 호출합니다. 함수는 프로젝트에서 제공하는 [기본 환경변수](https://supabase.com/docs/guides/functions/secrets)를 사용합니다. 플랫폼 JWT 검사를 끄고 함수가 공개 키와 앱 전용 세션, 최초 비밀번호 변경 여부, 부서별 권한을 검사합니다. 이름과 Argon2id 인증을 유지하며 Next.js가 세션을 HttpOnly 쿠키로 보관합니다. `youth` 스키마를 Data API에 노출하지 마세요. 사진 처리와 S3 서명은 Next.js에서 담당합니다.

배포 전에는 함수가 없다는 오류가 표시됩니다. 공개 키와 URL이 있는 상태에서는 다른 DB로 자동 전환하지 않습니다. `npm run local`은 언제나 별도의 예시 DB를 사용합니다.

### SQL Editor로 직접 적용하기

대상 프로젝트의 [SQL Editor](https://supabase.com/dashboard/project/_/sql)에서 필요한 파일을 실행합니다. 초기 설치를 `npm run db:setup`으로 할 때는 SQL을 먼저 실행하는 단계를 생략할 수 있습니다.

| 대상 | 실행할 SQL | 성공 시 확인할 결과 |
| --- | --- | --- |
| 이 앱의 `youth.reading_events`가 이미 있는 DB | [add-reflections.sql](supabase/sql-editor/add-reflections.sql) | `reflection / text / YES`. 기존 기록을 유지하며 여러 번 실행할 수 있습니다. |
| 기존 프로젝트에 개인·부서 집계표 추가 | [add-reading-totals.sql](supabase/sql-editor/add-reading-totals.sql) | 기존 회원과 기록을 유지하고 자동 갱신 및 합계 검증을 완료합니다. |
| 연간 집계가 있는 기존 중고등부 DB | [reading-ranges.sql](supabase/sql-editor/reading-ranges.sql) | 함수 배포 직전에 한 번 실행합니다. 같은 요청의 연속된 장을 병합하고 전환 전후의 장별 날짜·작성자·묵상을 검증합니다. |
| 범위 저장이 적용된 기존 중고등부 DB | [reading-repeats.sql](supabase/sql-editor/reading-repeats.sql) | 반복 횟수 저장을 허용합니다. DB 적용 후 `youth-api`와 웹 화면을 순서대로 배포합니다. |
| `youth` 스키마와 `youth_app` 역할이 없는 새 DB | [new-project.sql](supabase/sql-editor/new-project.sql) | `66 / 1189 / true`. 묵상 열이 포함됩니다. 아래 연결 설정 후 `npm run db:setup`으로 서버 계정에 암호를 설정하고 첫 관리자와 올해 읽기표를 만듭니다. |

SQL 파일은 앱의 마이그레이션과 성경 목록에서 생성합니다. 소스가 바뀌면 `npm run db:sql`로 다시 만들 수 있습니다. SQL Editor에서 실행해도 Supabase CLI의 마이그레이션 이력에는 자동 등록되지 않으므로 같은 DB에 초기 SQL을 중복 실행하지 마세요.

### 선택 사항인 PostgreSQL 직접 연결과 첫 관리자 설정

이미 `youth` 스키마와 회원이 있으면 Edge Function 방식으로 접속할 때 이 단계는 생략하세요. 두 공개 변수가 모두 비어 있을 때만 Next.js 서버에서 `NEXT_PUBLIC_DATABASE_URL`을 사용합니다. 이 주소에는 `postgresql://`로 시작하는 DB 연결 문자열이 필요합니다.

1. 별도의 Supabase 프로젝트에서 [Connect](https://supabase.com/docs/guides/database/connecting-to-postgres) 화면의 연결 주소를 확인합니다. `.env.example`을 `.env.local`로 복사합니다. 비밀번호에 URL 특수 문자가 있다면 URL 인코딩합니다.
2. `NEXT_PUBLIC_MIGRATION_DATABASE_URL`에 소유자 직접 연결 또는 세션 풀러 주소를 설정합니다. `NEXT_PUBLIC_DATABASE_URL`은 같은 프로젝트의 전용 역할 `youth_app`을 사용합니다. 풀러의 사용자 이름은 `youth_app.<project-ref>`입니다. 직접 연결은 `youth_app`을 사용합니다. 실행용 암호는 20자 이상으로 별도 생성합니다. 연결 시 서버 인증서를 검증하며 필요한 경우 `NEXT_PUBLIC_PG_CA_CERT`에 프로젝트 CA를 설정합니다.
3. `NEXT_PUBLIC_INITIAL_ADMIN_NAME`과 `NEXT_PUBLIC_INITIAL_ADMIN_PASSWORD`를 채웁니다. 초기 암호는 12자 이상입니다. `npm run db:setup`은 최초 실행에서 전용 `youth` 스키마와 `youth_app` 역할, 성경 장 목록, 첫 관리자 및 올해 기본 읽기표를 만듭니다. 다시 실행하면 해당 역할의 DB 암호를 `NEXT_PUBLIC_DATABASE_URL` 값으로 맞추며 기존 회원을 초기화하지 않습니다. [초기 마이그레이션](supabase/migrations/20261221094823_youth_reading.sql)을 적용한 기존 DB에는 새 버전 실행 전에 [묵상 열 추가](supabase/migrations/20261221103724_reading_reflections.sql)를 적용합니다. `npm run db:setup`과 `npm run local`은 묵상 열을 자동으로 추가합니다.
4. [Data API 설정](https://supabase.com/docs/guides/api/securing-your-api)에서 `youth`를 외부 노출 스키마에 포함하지 않습니다. 이 프로젝트에서 사용하는 API는 Next.js 서버가 제공하므로 전용 프로젝트라면 Data API를 끌 수 있습니다. 회원과 부서별 접근 권한은 서버가 세션과 현재 DB 관계를 사용해 검사합니다.
5. `NEXT_PUBLIC_APP_ORIGIN`은 브라우저에서 여는 정확한 출처로 지정합니다. 끝의 슬래시는 제외합니다. 운영은 HTTPS를 사용합니다. 배포 환경에는 실행용 DB 주소, 출처, S3 설정만 넣고 마이그레이션 계정과 초기 암호는 제외합니다.

## AWS S3 연결

위바이블의 S3 지역·버킷·키 설정과 UUID 기반 경로, 업로드 후 DB 반영, 실패 시 삭제 방식을 서버에 맞춰 구현했습니다. [서명 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)로 브라우저가 임시 파일을 올리고 서버가 실제 이미지 형식과 용량을 검사합니다. 최대 5MB의 JPEG·PNG·WebP를 받아 512px 이내 WebP로 저장합니다.

- 비공개 버킷을 준비하고 `NEXT_PUBLIC_AWS_REGION`, `NEXT_PUBLIC_AWS_S3_BUCKET_NAME`을 설정합니다. 서버의 IAM 역할을 사용하면 키 두 개를 비워 둡니다. 직접 설정할 때는 `NEXT_PUBLIC_AWS_ACCESS_KEY_ID`와 `NEXT_PUBLIC_AWS_SECRET_ACCESS_KEY`를 함께 입력합니다.
- `guri-youth-bible/*` 경로에 한해 GetObject, PutObject, DeleteObject 권한이 필요합니다. 접속 점검 명령의 HeadBucket은 별도로 버킷 수준의 ListBucket 권한을 요구할 수 있습니다.
- 브라우저에서 업로드할 수 있도록 아래 CORS의 예시 도메인을 실제 `NEXT_PUBLIC_APP_ORIGIN`으로 바꿉니다. `guri-youth-bible/tmp/`에 하루 만료 수명 주기 규칙을 두면 중단된 업로드도 정리됩니다. 임시·이전 객체의 삭제가 실패하면 서버 로그를 확인합니다.

```json
[
  {
    "AllowedOrigins": ["https://example.org"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 300
  }
]
```

## 실행 및 검증

| 명령 | 동작 |
| --- | --- |
| `npm run db:sql` | 데이터베이스 접속 없이 신규 설치, 묵상 추가 및 역할 설정 SQL 생성 |
| `npm run supabase:build` | 서버 로직을 Deno 함수용 `supabase/functions/youth-api/index.js`로 변환 |
| `npm run supabase:deploy` | 역할 전환 권한 확인 및 설정, 함수 배포, DB 점검 |
| `npm run supabase:check` | 함수의 공개 키 검증, DB 연결, 실행 역할, 성경 목록과 묵상 열 확인 |
| `npm run check:services` | 설정된 DB의 실행 역할, 스키마 접근 범위, 성경 목록과 S3 버킷 접근을 읽기 전용으로 확인 |
| `npm run dev` | `.env`, `.env.local`을 읽는 개발 서버 |
| `npm run typecheck` | TypeScript 검사 |
| `npm test` | 별도 임시 PostgreSQL에서 권한, 중복 요청, 범위 전환, 동시 차감, 순위·통독과 마감 검사 |
| `npm run build` | 배포용 Next.js 빌드 및 브라우저용 파일의 서버 전용 설정 검사 |
| `npm run test:browser` | 빌드 후 설치된 Chrome으로 임시 DB·S3·서버를 띄워 실제 입력, 세션과 사진 확인 |
| `npm run test:edge` | 빌드 후 Deno와 임시 PostgreSQL을 이용해 Supabase 함수 경유 방식으로 같은 브라우저 테스트 실행 |
| `npm run test:load` | 별도 임시 PostgreSQL에 300명·10개 부서·107만 100장 분량의 범위 59,400건을 만들어 통합 집계 확인 |
| `npm run preview:shots` | 로컬 예시 서버가 실행 중일 때 Chrome으로 화면을 촬영해 `.local/`에 저장 |
| `npm start` | 빌드한 앱을 설정된 서버 환경으로 실행 |

테스트는 로컬 전용 포트 3213, 4580, 54380, 54382, 54383, 54385, 54386을 사용합니다. 회원 정보와 읽기 기록은 서버에서 관리합니다. 배포 전에는 실제 버킷의 CORS, 서버와 DB의 TLS 연결, 관리자 초기 로그인, 백업 복원 및 실기기 입력을 확인합니다.
