import { Client } from "pg";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { createStorage } from "../src/server/s3";
import { connection, HttpError } from "../src/server/db";
import { books } from "../src/domain/common";
import { callSupabase, supabaseConfig } from "../src/server/supabase";
const db = process.env.NEXT_PUBLIC_DATABASE_URL;
async function checkDB() {
  const config = supabaseConfig();
  if (config) {
    const data = (await callSupabase(config, { action: "health" })) as {
      ready?: boolean;
    };
    if (data?.ready !== true) throw Error("Supabase 연결을 확인해 주세요.");
    return;
  }
  if (process.argv.includes("--database-only"))
    throw new HttpError(503, "Supabase URL과 공개 키를 설정해 주세요.");
  if (!db) throw Error("NEXT_PUBLIC_DATABASE_URL");
  const c = new Client(connection(db));
  await c.connect();
  try {
    const { rows } = await c.query(
      "select current_user as role,(select count(*)::int from youth.bible_chapters) as chapters,has_schema_privilege('public','youth','USAGE') as exposed",
    );
    const catalog = await c.query(
      "select id,code,name,size from youth.bible_books order by id",
    );
    await c.query(
      "select ap.revoked_at,e.reflection,e.end_chapter,e.delta,p.version,m.total from youth.reading_events e,youth.reading_plans p,youth.monthly_readers m,youth.mission_comments mc,youth.member_avatars av,youth.avatar_purchases ap,youth.super_admins sa limit 0",
    );
    if (
      rows[0].role !== "youth_app" ||
      rows[0].chapters !== 1189 ||
      rows[0].exposed ||
      JSON.stringify(catalog.rows) !== JSON.stringify(books)
    )
      throw Error("catalog or role");
  } finally {
    await c.end();
  }
}
async function checkStorage() {
  const { Bucket, client } = createStorage(process.env, 1);
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } finally {
    client.destroy();
  }
}
const result = await Promise.allSettled(
  process.argv.includes("--database-only")
    ? [checkDB()]
    : [checkDB(), checkStorage()],
);
for (const [i, r] of result.entries()) {
  console.log(
    i ? "S3 버킷 확인" : "DB 연결과 성경 목록 확인",
    r.status === "fulfilled"
      ? "성공"
      : "실패 (" +
          (r.reason instanceof HttpError
            ? r.reason.message
            : r.reason?.code || r.reason?.name || "설정 확인") +
          ")",
  );
  if (r.status === "rejected") process.exitCode = 1;
}
