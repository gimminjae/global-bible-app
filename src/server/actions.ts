import { z } from "zod";
import { authenticate, changePassword, login } from "./auth";
import { input, mutate } from "./commands";
import { dashboard, screens } from "./dashboard";
import { activate, pending, photoKey, reserve } from "./assets";
import { check, digest, HttpError, transaction } from "./db";

// Allow year-long reading plans and multi-sheet batches.
export const BATCH_LIMIT = 1024 * 1024;
export const isReadingBatch = (type: unknown) =>
  type === "plan" || type === "readBatch" || type === "readingBatch";

export const requestSchema = z
  .object({
    action: z.enum([
      "health",
      "state",
      "photo",
      "login",
      "logout",
      "password",
      "change",
      "presign",
      "pending",
      "activate",
    ]),
    session: z.string().max(128).default(""),
    query: z.string().max(4096).optional(),
    body: z.unknown().optional(),
  })
  .strict();
export type Action = z.input<typeof requestSchema>;
const image = z.object({ id: z.uuid() });
const exclusiveCommands = [
  "plan",
  "inheritPlan",
  "deletePlanDays",
  "department",
  "editMember",
  "reset",
  "year",
  "participation",
  "createMember",
];

// The same authorization and transaction boundaries apply in Node and Supabase.
export async function execute(
  request: Action,
  ip: string | null,
  edgeUrl?: string,
) {
  const { action, session, query, body } = requestSchema.parse(request);
  const change = action === "change" ? input.parse(body) : null;
  const readOnly =
    action === "health" || action === "state" || action === "photo";
  const exclusive =
    action === "password" ||
    (change && exclusiveCommands.includes(change.command.type));
  const params = new URLSearchParams(query);
  const screen = params.has("screen")
    ? z.enum(screens).parse(params.get("screen"))
    : undefined;
  return transaction(
    async (db) => {
      if (action === "health") {
        const row = await db.one<{
          books: number;
          chapters: number;
          role: string;
        }>(
          "select current_user as role,(select count(*)::int from bible_books) books,(select count(*)::int from bible_chapters) chapters",
        );
        await db.all(`select ap.revoked_at,e.reflection,e.end_chapter,e.delta,t.rounds,d.participants
          from reading_events e, member_reading_totals t, department_reading_totals d,reading_plans p,monthly_readers r,mission_comments mc,member_avatars av,avatar_purchases ap,super_admins sa limit 0`);
        check(
          row.role === "youth_app" && row.books === 66 && row.chapters === 1189,
          "성경 목록과 DB 역할을 확인해 주세요.",
          503,
        );
        return { ready: true };
      }
      if (action === "login") {
        const v = z
          .object({
            name: z.string().trim().min(1).max(60),
            password: z.string().min(1).max(128),
          })
          .parse(body);
        // Return failed logins normally so the transaction persists rate limits.
        const result = await login(db, v.name, v.password, ip);
        if (screen !== "home" || !result.token || result.mustChange)
          return result;
        return {
          ...result,
          state: await dashboard(
            db,
            await authenticate(db, result.token),
            new URLSearchParams(),
            "home",
          ),
        };
      }
      if (action === "logout") {
        await db.all("delete from sessions where token_hash=$1", [
          digest(session),
        ]);
        return {};
      }
      const me = await authenticate(db, session, action === "password");
      if (action === "password") {
        const v = z
          .object({
            old: z.string().max(128),
            next: z.string().min(8).max(128),
          })
          .parse(body);
        await changePassword(db, me, v.old, v.next);
        return {};
      }
      if (action === "state") return dashboard(db, me, params, screen);
      if (action === "photo")
        return photoKey(db, me, z.uuid().parse(params.get("id")));
      if (change) {
        const result = await mutate(db, me, change);
        // Rebuild this view on retries too. Never put a private snapshot in
        // mutation_requests or return an old snapshot under new permissions.
        if (!screen) return result;
        const edit = change.command;
        const self = edit.type === "editMember" && edit.id === me.id;
        if (self && !edit.active) return { result, signedOut: true };
        const actor = self ? await authenticate(db, session) : me;
        const home = screen === "admin" && !actor.admin;
        return {
          result,
          home,
          state: await dashboard(db, actor, params, home ? "home" : screen),
        };
      }
      if (action === "presign") {
        const v = z
          .object({
            department: z.uuid().nullable(),
            size: z.int(),
            mime: z.string(),
          })
          .parse(body);
        return reserve(db, me, v.department, v.size, v.mime);
      }
      if (action === "pending") return pending(db, me, image.parse(body).id);
      if (action === "activate") {
        const v = image
          .extend({
            bytes: z
              .int()
              .positive()
              .max(5 * 1024 * 1024),
          })
          .parse(body);
        return activate(db, me, v.id, v.bytes);
      }
      throw new HttpError(404, "경로를 찾을 수 없습니다.");
    },
    readOnly,
    edgeUrl,
    readOnly ? undefined : exclusive ? "exclusive" : "shared",
  );
}

export function failure(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return new HttpError(400, "입력값과 날짜 범위를 확인해 주세요.");
  const code = (e as { code?: string })?.code;
  if (code === "23505") return new HttpError(409, "이미 등록된 이름입니다.");
  if (code === "22P02" || code === "23503" || code === "23514")
    return new HttpError(400, "선택한 값이 유효하지 않습니다.");
  if (code === "42P01" || code === "42703" || code === "42704")
    return new HttpError(
      503,
      "Supabase의 youth 스키마와 마이그레이션을 확인해 주세요.",
    );
  if (code === "42501")
    return new HttpError(
      503,
      "DB 연결 계정에 youth_app 역할을 사용할 권한이 필요합니다.",
    );
  console.error("처리 오류", code ?? (e as Error)?.name);
  return new HttpError(500, "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
}
