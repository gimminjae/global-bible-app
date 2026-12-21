# 구리청년 성경읽기

구리교회 청년회의 연간 성경읽기표와 개인·부서별 현황을 관리하는 Next.js 앱입니다. 위바이블의 66권 목록과 장별 횟수, 청록색 진행률 표시, 공동 순위 방식을 반영했습니다. 회원 한 명은 같은 연도에도 여러 읽기표를 가질 수 있습니다.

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
| 강도윤 | 소망부 회원 | 내 읽기표 → 읽기표 추가 → 여러 장 기록, 반복 입력 및 취소 |

로컬 앱은 127.0.0.1의 3210, 54379, 4579 포트를 사용합니다. 브라우저 주소도 `127.0.0.1`을 사용합니다. Ctrl+C로 중지합니다. `.local/`에 보관된 DB와 사진은 다음 실행 때도 유지됩니다. 가입자 명단이나 실제 AWS 설정을 사용하지 않고 시도할 수 있습니다.

## 사용 방법

- 홈의 **읽기 기록하기**에서 기본 표를 열거나 내 읽기표에서 새 표를 만듭니다. 읽은 날짜를 고르고 원하는 책과 장을 누르면 한 번씩 기록됩니다. **여러 장 기록**은 한 권 안에서 시작 장과 마지막 장을 지정합니다.
- **묵상 내용 (선택)**에 글을 적고 장 번호를 누르면 해당 회차에 묵상이 함께 저장됩니다. 최대 2,000자까지 적을 수 있습니다. 여러 장을 한꺼번에 기록하면 각 장에 같은 글이 저장되고, 이후에는 한 건씩 수정할 수 있습니다.
- **읽기 기록** 또는 장 번호 밑의 **−** 버튼에서 해당 회차를 찾습니다. **기록 수정**을 누르면 날짜와 묵상을 수정할 수 있습니다. 묵상만 지우려면 입력란을 비우고 저장합니다. 읽기 기록을 취소하면 해당 묵상도 함께 삭제됩니다. 읽기표를 보관하면 기록을 남겨 둔 채 입력을 잠급니다.
- **내 정보 → 변경 이력**에서도 현재 남아 있는 묵상을 확인하고 페이지 안에서 검색할 수 있습니다. 묵상은 앱에서 본인만 읽고 쓸 수 있습니다. 임원과 관리자가 다른 회원의 날짜를 정정해도 글은 유지되며 공용 변경 이력에는 본문이 들어가지 않습니다.
- 순위에서 개인과 부서를 전환합니다. 한 사람이 두 표에 창세기 1장을 기록하면 진행률은 1장, 총 읽기량은 2장입니다. 모든 장의 읽기 횟수 중 최솟값이 통독 횟수입니다. 동률은 1, 1, 2위로 표시합니다.
- 부서 평균은 회원별 고유 장 수 합계를 집계 인원 × 1,189로 나눕니다. 미기록 회원도 분모에 포함합니다. 집계 제외는 개인의 읽기 기록을 변경하지 않습니다.
- 임원은 현재 소속 부서 회원에게만 대리 입력할 수 있습니다. 다른 사람의 표를 변경할 때와 마감된 연도에 관리자 정정을 할 때 사유를 남깁니다. 본인 기록 변경은 내 정보에서, 전체 변경 이력은 관리에서 확인합니다.
- 관리 → 회원에서 표시 이름과 로그인 이름을 구분합니다. 동명이인은 로그인 이름만 다르게 지정합니다. 임시 비밀번호로 접속하면 먼저 비밀번호를 바꿉니다. 소속 변경 시 기존 임원 권한이 해제되므로 새 부서 임원 지정은 별도로 저장합니다.
- 현재 소속을 바꿔도 연도별 집계 부서는 유지됩니다. 관리 → 회원 → 연간 집계에서 필요할 때만 변경합니다. 관리 → 연도에서 새로운 연도를 열면 해당 연도의 참여자와 기본 읽기표가 생깁니다.

## Supabase PostgreSQL 연결

위바이블의 Expo 앱과 새 웹앱은 인증 방식이 다릅니다. 이 앱은 Next.js 서버에서 이름과 Argon2id 비밀번호 해시를 검증하고 7일간 유효한 HttpOnly 세션을 사용합니다. `src/server/db.ts`는 Supabase의 PostgreSQL 연결 주소를 사용합니다. Expo의 공개 URL과 publishable key만으로는 이 연결을 만들 수 없습니다.

### SQL Editor로 직접 적용하기

대상 프로젝트의 [SQL Editor](https://supabase.com/dashboard/project/_/sql)에서 아래 파일 중 한 개를 골라 전체 내용을 실행합니다. 앱의 `npm run db:setup`으로 설치하는 경우 SQL을 먼저 실행하는 단계는 생략할 수 있습니다.

| 대상 | 실행할 SQL | 성공 시 확인할 결과 |
| --- | --- | --- |
| 이 앱의 `youth.reading_events`가 이미 있는 DB | [add-reflections.sql](supabase/sql-editor/add-reflections.sql) | `reflection / text / YES`. 기존 기록을 유지하며 여러 번 실행할 수 있습니다. |
| `youth` 스키마와 `youth_app` 역할이 없는 새 DB | [new-project.sql](supabase/sql-editor/new-project.sql) | `66 / 1189 / true`. 묵상 열이 포함됩니다. 아래 연결 설정 후 `npm run db:setup`으로 서버 계정에 암호를 설정하고 첫 관리자와 올해 읽기표를 만듭니다. |

두 파일은 앱의 마이그레이션과 성경 목록에서 생성합니다. 소스가 바뀌면 `npm run db:sql`로 다시 만들 수 있습니다. SQL Editor에서 실행해도 Supabase CLI의 마이그레이션 이력에는 자동 등록되지 않으므로 같은 DB에 초기 SQL을 중복 실행하지 마세요.

### 앱 연결과 첫 관리자 설정

1. 별도의 Supabase 프로젝트에서 [Connect](https://supabase.com/docs/guides/database/connecting-to-postgres) 화면의 연결 주소를 확인합니다. `.env.example`을 `.env.local`로 복사합니다. 비밀번호에 URL 특수 문자가 있다면 URL 인코딩합니다.
2. `MIGRATION_DATABASE_URL`에 소유자 직접 연결 또는 세션 풀러 주소를 설정합니다. `DATABASE_URL`은 같은 프로젝트의 전용 역할 `youth_app`을 사용합니다. 풀러의 사용자 이름은 `youth_app.<project-ref>`입니다. 직접 연결은 `youth_app`을 사용합니다. 실행용 암호는 20자 이상으로 별도 생성합니다. 연결 시 서버 인증서를 검증하며 필요한 경우 `PG_CA_CERT`에 프로젝트 CA를 설정합니다.
3. `INITIAL_ADMIN_NAME`과 `INITIAL_ADMIN_PASSWORD`를 채웁니다. 초기 암호는 12자 이상입니다. `npm run db:setup`은 최초 실행에서 전용 `youth` 스키마와 `youth_app` 역할, 성경 장 목록, 첫 관리자 및 올해 기본 읽기표를 만듭니다. 다시 실행하면 해당 역할의 DB 암호를 `DATABASE_URL` 값으로 맞추며 기존 회원을 초기화하지 않습니다. [초기 마이그레이션](supabase/migrations/20261221094823_youth_reading.sql)을 적용한 기존 DB에는 새 버전 실행 전에 [묵상 열 추가](supabase/migrations/20261221103724_reading_reflections.sql)를 적용합니다. `npm run db:setup`과 `npm run local`은 묵상 열을 자동으로 추가합니다.
4. [Data API 설정](https://supabase.com/docs/guides/api/securing-your-api)에서 `youth`를 외부 노출 스키마에 포함하지 않습니다. 이 프로젝트에서 사용하는 API는 Next.js 서버가 제공하므로 전용 프로젝트라면 Data API를 끌 수 있습니다. 회원과 부서별 접근 권한은 서버가 세션과 현재 DB 관계를 사용해 검사합니다.
5. `APP_ORIGIN`은 브라우저에서 여는 정확한 출처로 지정합니다. 끝의 슬래시는 제외합니다. 운영은 HTTPS를 사용합니다. 배포 환경에는 실행용 DB 주소, 출처, S3 설정만 넣고 마이그레이션 계정과 초기 암호는 제외합니다.

## AWS S3 연결

위바이블의 S3 지역·버킷·키 설정과 UUID 기반 경로, 업로드 후 DB 반영, 실패 시 삭제 방식을 서버에 맞춰 구현했습니다. [서명 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)로 브라우저가 임시 파일을 올리고 서버가 실제 이미지 형식과 용량을 검사합니다. 최대 5MB의 JPEG·PNG·WebP를 받아 512px 이내 WebP로 저장합니다.

- 비공개 버킷을 준비하고 `AWS_REGION`, `AWS_S3_BUCKET_NAME`을 설정합니다. 서버의 IAM 역할 또는 `AWS_ACCESS_KEY_ID`와 `AWS_SECRET_ACCESS_KEY`를 사용합니다. 새 프로젝트에서는 키에 `EXPO_PUBLIC_`이나 `NEXT_PUBLIC_` 접두사를 붙이지 않습니다.
- `guri-youth-bible/*` 경로에 한해 GetObject, PutObject, DeleteObject 권한이 필요합니다. 접속 점검 명령의 HeadBucket은 별도로 버킷 수준의 ListBucket 권한을 요구할 수 있습니다.
- 브라우저에서 업로드할 수 있도록 아래 CORS의 예시 도메인을 실제 `APP_ORIGIN`으로 바꿉니다. `guri-youth-bible/tmp/`에 하루 만료 수명 주기 규칙을 두면 중단된 업로드도 정리됩니다. 임시·이전 객체의 삭제가 실패하면 서버 로그를 확인합니다.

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
| `npm run db:sql` | 데이터베이스 접속 없이 `supabase/sql-editor/`의 신규 설치 및 묵상 추가 SQL 생성 |
| `npm run check:services` | 설정된 DB의 실행 역할, 스키마 접근 범위, 성경 목록과 S3 버킷 접근을 읽기 전용으로 확인 |
| `npm run dev` | `.env.local`에 연결한 개발 서버 |
| `npm run typecheck` | TypeScript 검사 |
| `npm test` | 별도 임시 PostgreSQL에서 권한, 중복 요청, 동시 취소, 순위·통독과 마감 검사 |
| `npm run build` | 배포용 Next.js 빌드 |
| `npm run test:browser` | 빌드 후 설치된 Chrome으로 임시 DB·S3·서버를 띄워 실제 입력, 세션과 사진 확인 |
| `npm run test:load` | 별도 임시 PostgreSQL에 300명·10개 부서·107만 100건을 만들어 통합 집계 확인 |
| `npm run preview:shots` | 로컬 예시 서버가 실행 중일 때 Chrome으로 화면을 촬영해 `.local/`에 저장 |
| `npm start` | 빌드한 앱을 설정된 서버 환경으로 실행 |

테스트는 로컬 전용 포트 3211, 4580, 54380, 54382, 54383을 사용합니다. 회원 정보와 읽기 기록은 서버에서 관리합니다. 배포 전에는 실제 버킷의 CORS, 서버와 DB의 TLS 연결, 관리자 초기 로그인, 백업 복원 및 실기기 입력을 확인합니다.
