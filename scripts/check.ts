import { Client } from "pg";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { connection } from "../src/server/db";
import { books } from "../src/domain/common";
const {
  DATABASE_URL: db,
  AWS_S3_BUCKET_NAME: Bucket,
  AWS_REGION: region,
} = process.env;
async function checkDB() {
  if (!db) throw Error("DATABASE_URL");
  const c = new Client(connection(db));
  await c.connect();
  try {
    const { rows } = await c.query(
      "select current_user as role,(select count(*)::int from youth.bible_chapters) as chapters,has_schema_privilege('public','youth','USAGE') as exposed",
    );
    const catalog = await c.query(
      "select id,code,name,size from youth.bible_books order by id",
    );
    await c.query("select reflection from youth.reading_events limit 0");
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
  if (!Bucket || !region) throw Error("AWS_S3_BUCKET_NAME, AWS_REGION");
  const client = new S3Client({
    region,
    forcePathStyle: !!process.env.AWS_ENDPOINT_URL_S3,
    maxAttempts: 1,
  });
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } finally {
    client.destroy();
  }
}
const result = await Promise.allSettled([checkDB(), checkStorage()]);
for (const [i, r] of result.entries()) {
  console.log(
    i ? "S3 버킷 확인" : "PostgreSQL 권한과 성경 목록 확인",
    r.status === "fulfilled"
      ? "성공"
      : "실패 (" + (r.reason?.code || r.reason?.name || "설정 확인") + ")",
  );
  if (r.status === "rejected") process.exitCode = 1;
}
