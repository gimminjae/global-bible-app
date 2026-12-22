import { provision } from "./provision";
const {
  NEXT_PUBLIC_MIGRATION_DATABASE_URL: url,
  NEXT_PUBLIC_INITIAL_ADMIN_NAME: name,
  NEXT_PUBLIC_INITIAL_ADMIN_PASSWORD: pw,
} = process.env;
if (!url || !name?.trim() || !pw || pw.length < 12)
  throw Error(
    "관리용 DB 주소와 초기 관리자 이름, 12자 이상의 비밀번호를 설정하세요.",
  );
const runtime = new URL(process.env.NEXT_PUBLIC_DATABASE_URL || "");
if (
  runtime.username.split(".")[0] !== "youth_app" ||
  decodeURIComponent(runtime.password).length < 20
)
  throw Error(
    "NEXT_PUBLIC_DATABASE_URL에는 youth_app 전용 계정과 20자 이상의 암호를 사용하세요.",
  );
const owner = new URL(url);
const project = (v: URL) =>
  v.hostname.endsWith(".pooler.supabase.com")
    ? v.username.split(".")[1]
    : v.hostname.replace(/^db\./, "").split(".")[0];
if (!project(runtime) || project(runtime) !== project(owner))
  throw Error("관리용과 실행용 연결 주소의 프로젝트가 다릅니다.");
await provision(url, name, pw, undefined, decodeURIComponent(runtime.password));
console.log("기준 데이터와 관리자 계정 확인 완료");
