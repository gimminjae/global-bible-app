import { Pool, type PoolClient, type QueryResultRow } from "pg";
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
export function connection(url: string) {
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
          ca: process.env.PG_CA_CERT?.replaceAll("\\n", "\n"),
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
) {
  check(process.env.DATABASE_URL, "데이터베이스 연결을 설정해 주세요.", 503);
  const pool = (globals.youthPool ??= new Pool({
    ...connection(process.env.DATABASE_URL),
    max: 6,
  }));
  const client = await pool.connect();
  try {
    await client.query(
      readOnly ? "begin isolation level repeatable read read only" : "begin",
    );
    await client.query("set local search_path = youth, pg_catalog");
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
