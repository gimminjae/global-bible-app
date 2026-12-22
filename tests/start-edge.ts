import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { once } from "node:events";
import { callSupabase } from "../src/server/supabase";
import { HttpError } from "../src/server/db";

export async function startTestEdge(dbUrl: string) {
  const url = "http://127.0.0.1:54385";
  const key = "sb_publishable_" + randomBytes(18).toString("base64url");
  const server = spawn(
    "deno",
    [
      "run",
      "--no-config",
      "--node-modules-dir=none",
      "--allow-env",
      "--allow-net=127.0.0.1",
      "supabase/functions/youth-api/index.js",
    ],
    {
      stdio: "inherit",
      env: {
        NODE_ENV: "test",
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NEXT_PUBLIC_YOUTH_TEST: "1",
        SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: key }),
        SUPABASE_DB_URL: dbUrl,
      },
    },
  );
  const close = async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const ended = once(server, "exit");
      server.kill("SIGTERM");
      await ended;
    }
  };
  try {
    let ready = false;
    for (let i = 0; i < 100 && server.exitCode === null; i++) {
      if (
        await fetch(url, { method: "POST" })
          .then((r) => r.status === 403)
          .catch(() => false)
      ) {
        ready = true;
        break;
      }
      await delay(150);
    }
    assert.ok(ready, "Deno 함수 서버 시작 실패");
    const config = { url, key };
    assert.deepEqual(await callSupabase(config, { action: "health" }), {
      ready: true,
    });
    await assert.rejects(
      callSupabase({ ...config, key: key + "x" }, { action: "health" }),
      (e) => e instanceof HttpError && e.status === 403,
    );
    await assert.rejects(
      callSupabase(config, { action: "state" }),
      (e) => e instanceof HttpError && e.status === 401,
    );
    console.log("Deno → PostgreSQL 연결, 공개 키 검증과 무세션 조회 차단 확인");
    return { url, key, close };
  } catch (e) {
    await close();
    throw e;
  }
}
