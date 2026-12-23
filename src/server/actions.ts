import { z } from "zod";
import { authenticate, changePassword, login } from "./auth";
import { input, mutate } from "./commands";
import { dashboard } from "./dashboard";
import { activate, pending, photoKey, reserve } from "./assets";
import { check, digest, HttpError, transaction } from "./db";

// Allow 66 book notes (2,000 characters each, including escaped JSON) in one save.
export const BATCH_LIMIT = 1024 * 1024;
export const isReadingBatch = (type: unknown) =>
  type === "readBatch" || type === "readingBatch";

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
        await db.all("select reflection from reading_events limit 0");
        check(
          row.role === "youth_app" && row.books === 66 && row.chapters === 1189,
          "성경 목록과 DB 역할을 확인해 주세요.",
          503,
        );
        return { ready: true };
      }
      if (!readOnly) {
        const exclusive =
          action === "password" ||
          (change && exclusiveCommands.includes(change.command.type));
        await db.all(
          exclusive
            ? "select pg_advisory_xact_lock(734210)"
            : "select pg_advisory_xact_lock_shared(734210)",
        );
      }
      if (action === "login") {
        const v = z
          .object({
            name: z.string().trim().min(1).max(60),
            password: z.string().min(1).max(128),
          })
          .parse(body);
        // Return failed logins normally so the transaction persists rate limits.
        return login(db, v.name, v.password, ip);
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
      const params = new URLSearchParams(query);
      if (action === "state") return dashboard(db, me, params);
      if (action === "photo")
        return photoKey(db, z.uuid().parse(params.get("id")));
      if (change) return mutate(db, me, change);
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
