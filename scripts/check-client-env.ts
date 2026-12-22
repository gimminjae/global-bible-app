import nextEnv from "@next/env";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The names are public by convention in Next.js. Block accidental client-side use.
const { combinedEnv } = nextEnv.loadEnvConfig(process.cwd());
const privateNames = [
  "NEXT_PUBLIC_DATABASE_URL",
  "NEXT_PUBLIC_MIGRATION_DATABASE_URL",
  "NEXT_PUBLIC_INITIAL_ADMIN_PASSWORD",
  "NEXT_PUBLIC_AWS_ACCESS_KEY_ID",
  "NEXT_PUBLIC_AWS_SECRET_ACCESS_KEY",
  "NEXT_PUBLIC_PG_CA_CERT",
];
const needles = privateNames.flatMap((name) => {
  const value = combinedEnv[name];
  return value
    ? [name, JSON.stringify(value), ...(value.length >= 16 ? [value] : [])]
    : [name];
});

for (const file of readdirSync(".next/static", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!file.isFile()) continue;
  const contents = readFileSync(join(file.parentPath, file.name));
  if (needles.some((needle) => contents.includes(needle))) {
    throw Error(
      "브라우저용 빌드에 서버 전용 설정이 포함되어 배포를 중단합니다.",
    );
  }
}
console.log("브라우저용 빌드의 서버 전용 설정 검사 통과");
