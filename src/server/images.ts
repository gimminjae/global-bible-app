import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import type { Member } from "../domain/common";
import { canEdit } from "./auth";
import { audit } from "./commands";
import { Db, check, HttpError } from "./db";
const MAX = 5 * 1024 * 1024;
const Bucket = process.env.AWS_S3_BUCKET_NAME;
let client: S3Client | undefined;
function storage() {
  check(
    Bucket && process.env.AWS_REGION,
    "사진 저장소가 설정되지 않았습니다.",
    503,
  );
  return (client ??= new S3Client({
    region: process.env.AWS_REGION,
    forcePathStyle: !!process.env.AWS_ENDPOINT_URL_S3,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 2,
  }));
}
const tmp = (id: string) => "guri-youth-bible/tmp/" + id;
export async function presign(
  db: Db,
  me: Member,
  dept: string | null,
  size: number,
  mime: string,
) {
  check(
    size > 0 &&
      size <= MAX &&
      ["image/png", "image/jpeg", "image/webp"].includes(mime),
    "5MB 이하의 JPG, PNG, WebP 사진을 선택하세요.",
    400,
  );
  if (dept) {
    check(canEdit(me, dept));
    await db.one("select id from departments where id=$1 and active", [dept]);
  }
  const id = randomUUID();
  await db.all(
    "insert into image_assets(id,member_id,department_id,uploader,s3_key,status,size_bytes) values($1,$2,$3,$4,$5,'pending',$6)",
    [id, dept ? null : me.id, dept, me.id, tmp(id), size],
  );
  const url = await getSignedUrl(
    storage(),
    new PutObjectCommand({
      Bucket,
      Key: tmp(id),
      ContentType: mime,
      ContentLength: size,
    }),
    { expiresIn: 180 },
  );
  return { id, url };
}
export async function complete(
  db: Db,
  me: Member,
  id: string,
  rollback: string[],
  cleanup: string[],
) {
  const asset = await db.one<{
    member_id: string | null;
    department_id: string | null;
    size_bytes: number;
  }>(
    `select member_id,department_id,size_bytes from image_assets where id=$1 and uploader=$2 and status='pending' and created_at>now()-interval '10 minutes' for update`,
    [id, me.id],
  );
  const dept = asset.department_id;
  check(dept ? canEdit(me, dept) : asset.member_id === me.id);
  const r = await storage().send(
    new GetObjectCommand({ Bucket, Key: tmp(id) }),
  );
  check(
    r.Body && r.ContentLength === asset.size_bytes,
    "업로드된 파일 크기가 다릅니다.",
    400,
  );
  const source = await r.Body.transformToByteArray();
  const img = sharp(source, { limitInputPixels: 30000000 });
  const encoded = await (async () => {
    try {
      const meta = await img.metadata();
      if (["jpeg", "png", "webp"].includes(meta.format))
        return await img
          .rotate()
          .resize(512, 512, { fit: "cover", withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer();
    } catch {}
    throw new HttpError(400, "유효한 이미지 파일을 선택하세요.");
  })();
  const Key =
    "guri-youth-bible/" +
    (dept ? "departments" : "members") +
    "/" +
    new Date().toISOString().slice(0, 10) +
    "/" +
    id +
    ".webp";
  const prev = await db.all<{ s3_key: string }>(
    `update image_assets set status='retired' where status='ready' and (member_id=$1 or department_id=$2) returning s3_key`,
    [asset.member_id, dept],
  );
  await storage().send(
    new PutObjectCommand({
      Bucket,
      Key,
      Body: encoded,
      ContentType: "image/webp",
    }),
  );
  rollback.push(Key);
  await db.all(
    "update image_assets set status='ready',s3_key=$1,size_bytes=$2 where id=$3",
    [Key, encoded.length, id],
  );
  await audit(db, me, "사진 변경", { id }, undefined, asset.member_id, dept);
  cleanup.push(tmp(id), ...prev.map((i) => i.s3_key));
  return { id };
}
export async function removeKeys(keys: string[]) {
  for (const Key of keys)
    await storage()
      .send(new DeleteObjectCommand({ Bucket, Key }))
      .catch(() => console.warn("사진 정리 재시도 필요"));
}
export async function photo(db: Db, id: string) {
  const row = await db.one<{ s3_key: string }>(
    "select s3_key from image_assets where id=$1 and status='ready'",
    [id],
  );
  return getSignedUrl(
    storage(),
    new GetObjectCommand({ Bucket, Key: row.s3_key }),
    { expiresIn: 180 },
  );
}
