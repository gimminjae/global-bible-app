import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { callSupabase, supabaseConfig } from "../src/server/supabase";

const dir = "supabase/functions/youth-api";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const versions = { ...pkg.dependencies, ...pkg.devDependencies };
await build({
  entryPoints: [dir + "/handler.ts"],
  outfile: dir + "/index.js",
  platform: "neutral",
  target: "es2022",
  format: "esm",
  banner: {
    js: '// Generated with npm run supabase:build.\nimport process from "node:process";',
  },
  bundle: true,
  external: ["node:*"],
  alias: { "@node-rs/argon2": resolve(dir, "password.ts") },
  plugins: [
    {
      name: "deno-npm",
      setup(b) {
        b.onResolve({ filter: /^(pg|zod|hash-wasm)$/ }, ({ path }) => ({
          path: "npm:" + path + "@" + versions[path],
          external: true,
        }));
      },
    },
  ],
});
console.log("Built " + dir + "/index.js");
if (process.argv.includes("--deploy")) {
  const config = supabaseConfig();
  const ref =
    config && /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(config.url)?.[1];
  if (!config || !ref)
    throw Error("Supabase 프로젝트의 기본 URL을 입력해 주세요.");
  const cli = resolve("node_modules/.bin/supabase");
  function run(...args: string[]) {
    const result = spawnSync(cli, [...args, "--remote=" + ref, "--yes"], {
      stdio: "inherit",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  console.log("Supabase 대상 프로젝트", ref);
  run("db", "query", "--file", "supabase/sql-editor/enable-edge.sql");
  run("functions", "deploy", "youth-api", "--use-api", "--no-verify-jwt");
  for (let i = 0; i < 5; i++) {
    try {
      const data = await callSupabase(config, { action: "health" });
      if (!(data as { ready?: boolean })?.ready)
        throw Error("Supabase 연결 확인 실패");
      console.log("youth-api 함수와 DB 연결을 확인했습니다.");
      break;
    } catch (e) {
      if (i === 4) throw e;
      await delay(1500);
    }
  }
}
