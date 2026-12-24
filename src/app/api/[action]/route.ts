import { NextRequest, NextResponse } from "next/server";
import { serverEnv } from "@/server/env";
import { z } from "zod";
import { check, HttpError } from "@/server/db";
import {
  BATCH_LIMIT,
  execute,
  failure,
  isReadingBatch,
  type Action,
} from "@/server/actions";
import { callSupabase, supabaseConfig } from "@/server/supabase";
import { screens, type Screen } from "@/server/dashboard";
import { requestOrigin } from "@/server/origin";
import { presign, processImage, removeKeys, photo } from "@/server/images";

export const runtime = "nodejs";
type Context = { params: Promise<{ action: string }> };
const headers = { "Cache-Control": "private, no-store" };
const json = (v: unknown, status = 200) =>
  NextResponse.json(v, { status, headers });
const cookie = "guri_youth_session";
function errorResponse(e: unknown) {
  const err = failure(e);
  return json({ error: err.message }, err.status);
}
function service(r: NextRequest, screen?: Screen) {
  const config = supabaseConfig();
  const session = r.cookies.get(cookie)?.value ?? "";
  const params = new URLSearchParams(r.nextUrl.search);
  if (screen) params.set("screen", screen);
  return (action: Action["action"], body?: unknown) => {
    const request = { action, session, body, query: params.toString() };
    return config
      ? callSupabase(config, request)
      : execute(
          request,
          process.env.VERCEL ? r.headers.get("x-real-ip") : null,
        );
  };
}

export async function GET(r: NextRequest, { params }: Context) {
  try {
    const { action } = await params;
    check(r.cookies.get(cookie)?.value, "로그인이 필요합니다.", 401);
    const screen = screens.find((name) => name === action);
    if (screen) return json(await service(r, screen)("state"));
    const call = service(r);
    if (action === "state") return json(await call("state"));
    if (action === "photo") {
      const row = z.object({ s3_key: z.string() }).parse(await call("photo"));
      return NextResponse.redirect(await photo(row.s3_key), {
        status: 307,
        headers,
      });
    }
    throw new HttpError(404, "경로를 찾을 수 없습니다.");
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(r: NextRequest, { params }: Context) {
  try {
    const { action } = await params;
    const origin = requestOrigin(
      r.headers,
      serverEnv("NEXT_PUBLIC_APP_ORIGIN") || r.nextUrl.origin,
    );
    check(origin, "요청 주소를 확인해 주세요.");
    check(
      r.headers.get("content-type")?.startsWith("application/json"),
      "요청 형식을 확인해 주세요.",
      400,
    );
    const limit = action === "change" ? BATCH_LIMIT : 32768;
    check(
      Number(r.headers.get("content-length") ?? 0) <= limit,
      "요청이 너무 큽니다.",
      413,
    );
    const raw = await r.text();
    const bytes = Buffer.byteLength(raw);
    check(bytes <= limit, "요청이 너무 큽니다.", 413);
    const body = JSON.parse(raw);
    check(
      bytes <= 32768 || isReadingBatch(body?.command?.type),
      "요청이 너무 큽니다.",
      413,
    );
    const call = service(r);
    if (action === "login") {
      const result = z
        .union([
          z.object({
            error: z.string(),
            status: z.union([z.literal(401), z.literal(429)]),
          }),
          z.object({
            token: z.string().min(1),
            mustChange: z.boolean(),
            state: z.unknown().optional(),
          }),
        ])
        .parse(await call("login", body));
      if ("error" in result)
        return json({ error: result.error }, result.status);
      const res = json({ mustChange: result.mustChange, state: result.state });
      res.cookies.set(cookie, result.token, {
        path: "/",
        httpOnly: true,
        secure: origin.startsWith("https:"),
        sameSite: "lax",
        maxAge: 604800,
      });
      return res;
    }
    if (action === "logout" || action === "password") {
      await call(action, body);
      const res = json({});
      res.cookies.delete(cookie);
      return res;
    }
    if (action === "change") return json(await call("change", body));
    if (action === "presign") {
      const v = z
        .object({ id: z.uuid(), size: z.int(), mime: z.string() })
        .parse(await call("presign", body));
      return json(await presign(v.id, v.size, v.mime));
    }
    if (action === "complete") {
      const { id } = z.object({ id: z.uuid() }).parse(body);
      const asset = z
        .object({
          key: z.string().startsWith("guri-youth-bible/youth/"),
          size_bytes: z.int(),
        })
        .parse(await call("pending", { id }));
      const bytes = await processImage(id, asset);
      const result = z
        .object({ retired: z.array(z.string()) })
        .parse(await call("activate", { id, bytes }));
      await removeKeys(result.retired);
      return json({ id });
    }
    throw new HttpError(404, "경로를 찾을 수 없습니다.");
  } catch (e) {
    return errorResponse(e);
  }
}
