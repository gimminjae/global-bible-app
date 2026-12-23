import {
  BATCH_LIMIT,
  isReadingBatch,
  execute,
  failure,
  requestSchema,
} from "../../../src/server/actions";
import { check } from "../../../src/server/db";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(
    options: { hostname?: string; port?: number },
    handler: (request: Request) => Promise<Response>,
  ): void;
};

const keys = Object.values(
  JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"),
);
const url = Deno.env.get("SUPABASE_DB_URL");
const json = (value: object, status = 200) =>
  Response.json(
    { app: "youth-api", ...value },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );

const listen =
  Deno.env.get("NEXT_PUBLIC_YOUTH_TEST") === "1"
    ? { hostname: "127.0.0.1", port: 54385 }
    : {};
Deno.serve(listen, async (req) => {
  try {
    const key = req.headers.get("apikey");
    check(
      key && key.startsWith("sb_publishable_") && keys.includes(key),
      "Supabase 공개 키를 확인해 주세요.",
      403,
    );
    check(
      req.method === "POST" &&
        req.headers.get("content-type")?.startsWith("application/json"),
      "잘못된 요청 형식입니다.",
      400,
    );
    check(url, "함수의 데이터베이스 설정을 확인해 주세요.", 503);
    const limit = BATCH_LIMIT + 65536;
    check(
      Number(req.headers.get("content-length") ?? 0) <= limit,
      "요청이 너무 큽니다.",
      413,
    );
    const raw = await req.arrayBuffer();
    check(raw.byteLength <= limit, "요청이 너무 큽니다.", 413);
    const dataIn = JSON.parse(new TextDecoder().decode(raw));
    check(
      raw.byteLength <= 65536 ||
        (dataIn?.action === "change" &&
          isReadingBatch(dataIn?.body?.command?.type)),
      "요청이 너무 큽니다.",
      413,
    );
    const input = requestSchema.parse(dataIn);
    // This key identifies the project. Every private operation still validates a session.
    const data = await execute(input, null, url);
    return json({ data });
  } catch (e) {
    const err = failure(e);
    return json({ error: err.message }, err.status);
  }
});
