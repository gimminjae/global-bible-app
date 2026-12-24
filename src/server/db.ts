import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { serverEnv } from "./env";
import { createHash } from "node:crypto";
import { hash } from "@node-rs/argon2";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  message = "접근 권한이 없습니다.",
  status = 403,
): asserts ok {
  if (!ok) throw new HttpError(status, message);
}
export const digest = (v: string) =>
  createHash("sha256").update(v).digest("hex");
export const passwordHash = (v: string) =>
  hash(v, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const normalize = (s: string) => s.trim().normalize("NFC");
export function assertYouthProject(url: string) {
  const parsed = new URL(url);
  check(
    ![parsed.hostname, decodeURIComponent(parsed.username)].some((v) =>
      v.toLowerCase().includes("awysztahpkbztccmdqun"),
    ),
    "중고등부 프로젝트에는 연결할 수 없습니다. 청년회 전용 Supabase를 설정해 주세요.",
    503,
  );
}
export function connection(url: string) {
  assertYouthProject(url);
  const parsed = new URL(url);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname);
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl"])
    parsed.searchParams.delete(key);
  return {
    connectionString: parsed.href,
    ssl: local
      ? false
      : {
          rejectUnauthorized: true,
          ca: serverEnv("NEXT_PUBLIC_PG_CA_CERT")?.replaceAll("\\n", "\n"),
        },
    connectionTimeoutMillis: 8000,
  };
}
const globals = globalThis as typeof globalThis & { youthPool?: Pool };
export class Db {
  constructor(public client: PoolClient) {}
  async all<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return (await this.client.query<T>(sql, params)).rows;
  }
  async first<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    return (await this.all<T>(sql, params))[0] as T | undefined;
  }
  async one<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    const row = await this.first<T>(sql, params);
    check(row, "요청한 정보를 찾을 수 없습니다.", 404);
    return row;
  }
}
export async function transaction<T>(
  work: (db: Db) => Promise<T>,
  readOnly = false,
  edgeUrl?: string,
  lock?: "exclusive" | "shared",
) {
  const url = edgeUrl ?? serverEnv("NEXT_PUBLIC_DATABASE_URL");
  check(
    url && /^postgres(ql)?:\/\//.test(url),
    "PostgreSQL 접속 주소 또는 Supabase URL과 공개 키를 설정해 주세요.",
    503,
  );
  if (!globals.youthPool) {
    globals.youthPool = new Pool({ ...connection(url), max: edgeUrl ? 2 : 6 });
    globals.youthPool.on("error", (e) =>
      console.error("DB 유휴 연결이 종료됐습니다.", e.name),
    );
  }
  const pool = globals.youthPool;
  const client = await pool.connect();
  try {
    // Fixed statements only. Send setup in a single round trip, including the
    // write lock that must precede authentication and permission checks.
    const setup = [
      readOnly ? "begin isolation level repeatable read read only" : "begin",
    ];
    if (edgeUrl) setup.push("set local role youth_app");
    setup.push("set local search_path = youth, pg_catalog");
    if (lock)
      setup.push(
        lock === "exclusive"
          ? "select pg_advisory_xact_lock(734210)"
          : "select pg_advisory_xact_lock_shared(734210)",
      );
    await client.query(setup.join(";"));
    const result = await work(new Db(client));
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
