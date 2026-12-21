import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { check, digest, HttpError, transaction } from "@/server/db";
import { authenticate, changePassword, login } from "@/server/auth";
import { dashboard } from "@/server/dashboard";
import { input, mutate } from "@/server/commands";
import { presign, complete, removeKeys, photo } from "@/server/images";
export const runtime = "nodejs";
type Context = { params: Promise<{ action: string }> };
const headers = { "Cache-Control": "private, no-store" };
const json = (v: unknown, status = 200) =>
  NextResponse.json(v, { status, headers });
const cookie = "guri_session";
const token = (r: NextRequest) => r.cookies.get(cookie)?.value ?? "";
function failure(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return json({ error: "입력값과 날짜 범위를 확인해 주세요." }, 400);
  const code = (e as { code?: string }).code;
  if (code === "23505") return json({ error: "이미 등록된 이름입니다." }, 409);
  if (code === "22P02" || code === "23503" || code === "23514")
    return json({ error: "선택한 값이 유효하지 않습니다." }, 400);
  console.error("처리 오류", code ?? (e as Error).name);
  return json(
    { error: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." },
    500,
  );
}
export async function GET(r: NextRequest, { params }: Context) {
  try {
    const { action } = await params;
    check(token(r), "로그인이 필요합니다.", 401);
    return await transaction(async (db) => {
      const me = await authenticate(db, token(r));
      if (action === "state")
        return json(await dashboard(db, me, r.nextUrl.searchParams));
      if (action === "photo") {
        const url = await photo(
          db,
          z.uuid().parse(r.nextUrl.searchParams.get("id")),
        );
        return NextResponse.redirect(url, { status: 307, headers });
      }
      throw new HttpError(404, "경로를 확인해 주세요.");
    }, true);
  } catch (e) {
    return failure(e);
  }
}
export async function POST(r: NextRequest, { params }: Context) {
  const rollback: string[] = [],
    cleanup: string[] = [];
  try {
    const { action } = await params;
    check(
      process.env.APP_ORIGIN &&
        r.headers.get("origin") === process.env.APP_ORIGIN,
      "요청 주소를 확인해 주세요.",
    );
    check(
      r.headers.get("content-type")?.startsWith("application/json") &&
        Number(r.headers.get("content-length") ?? 0) < 32768,
      "요청 형식을 확인해 주세요.",
      400,
    );
    const body = await r.json();
    const response = await transaction(async (db) => {
      // Access changes and year closings exclude concurrent writes. Ordinary readings can run in parallel.
      const exclusive =
        action === "password" ||
        (action === "change" &&
          [
            "department",
            "editMember",
            "reset",
            "year",
            "participation",
            "createMember",
          ].includes(body?.command?.type));
      await db.all(
        exclusive
          ? "select pg_advisory_xact_lock(734210)"
          : "select pg_advisory_xact_lock_shared(734210)",
      );
      if (action === "login") {
        const { name, password } = z
          .object({
            name: z.string().trim().min(1).max(60),
            password: z.string().min(1).max(128),
          })
          .parse(body);
        const result = await login(
          db,
          name,
          password,
          process.env.VERCEL ? r.headers.get("x-real-ip") : null,
        );
        if (!result.token) return json({ error: result.error }, result.status);
        const res = json({ mustChange: result.mustChange });
        res.cookies.set(cookie, result.token, {
          path: "/",
          secure: process.env.APP_ORIGIN!.startsWith("https:"),
          httpOnly: true,
          sameSite: "lax",
          maxAge: 604800,
        });
        return res;
      }
      if (action === "logout") {
        await db.all("delete from sessions where token_hash=$1", [
          digest(token(r)),
        ]);
        const res = json({});
        res.cookies.delete(cookie);
        return res;
      }
      const me = await authenticate(db, token(r), action === "password");
      if (action === "password") {
        const v = z
          .object({
            old: z.string().max(128),
            next: z.string().min(8).max(128),
          })
          .parse(body);
        await changePassword(db, me, v.old, v.next);
        const res = json({});
        res.cookies.delete(cookie);
        return res;
      }
      if (action === "change")
        return json(await mutate(db, me, input.parse(body)));
      if (action === "presign") {
        const p = z
          .object({
            department: z.uuid().nullable(),
            size: z.int(),
            mime: z.string(),
          })
          .parse(body);
        return json(await presign(db, me, p.department, p.size, p.mime));
      }
      if (action === "complete")
        return json(
          await complete(db, me, z.uuid().parse(body.id), rollback, cleanup),
        );
      throw new HttpError(404, "경로를 확인해 주세요.");
    });
    await removeKeys(cleanup);
    return response;
  } catch (e) {
    await removeKeys(rollback);
    return failure(e);
  }
}
