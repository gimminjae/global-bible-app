import { randomUUID } from "node:crypto";
import type { Member } from "../domain/common";

import { audit } from "./commands";
import { Db, check } from "./db";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const temporaryKey = (id: string) => "guri-youth-bible/youth/tmp/" + id;

export async function reserve(
  db: Db,
  me: Member,
  department: string | null,
  size: number,
  mime: string,
) {
  check(
    size > 0 &&
      size <= MAX_IMAGE_BYTES &&
      ["image/png", "image/jpeg", "image/webp"].includes(mime),
    "5MB 이하의 JPG, PNG, WebP 사진을 선택하세요.",
    400,
  );
  if (department) {
    check(me.admin);
    await db.one("select id from departments where id=$1 and active", [
      department,
    ]);
  }
  const id = randomUUID();
  await db.all(
    "insert into image_assets(id,member_id,department_id,uploader,s3_key,status,size_bytes) values($1,$2,$3,$4,$5,'pending',$6)",
    [id, department ? null : me.id, department, me.id, temporaryKey(id), size],
  );
  return { id, size, mime };
}

// Derive keys from the authorized reservation. Never accept an S3 path from a client.
export async function pending(db: Db, me: Member, id: string) {
  const asset = await db.one<{
    member_id: string | null;
    department_id: string | null;
    size_bytes: number;
    upload_date: string;
  }>(
    `select member_id,department_id,size_bytes,to_char(created_at at time zone 'UTC','YYYY-MM-DD') as upload_date
     from image_assets where id=$1 and uploader=$2 and status='pending'
       and created_at>now()-interval '10 minutes' for update`,
    [id, me.id],
  );
  const dept = asset.department_id;
  check(dept ? me.admin : asset.member_id === me.id);
  const key =
    "guri-youth-bible/youth/" +
    (dept ? "departments/" : "members/") +
    asset.upload_date +
    "/" +
    id +
    ".webp";
  return { ...asset, key };
}

export async function activate(db: Db, me: Member, id: string, bytes: number) {
  const asset = await pending(db, me, id);
  const prev = await db.all<{ s3_key: string }>(
    "update image_assets set status='retired' where status='ready' and (member_id=$1 or department_id=$2) returning s3_key",
    [asset.member_id, asset.department_id],
  );
  await db.all(
    "update image_assets set status='ready',s3_key=$1,size_bytes=$2 where id=$3",
    [asset.key, bytes, id],
  );
  await audit(
    db,
    me,
    "사진 변경",
    { id },
    undefined,
    asset.member_id,
    asset.department_id,
  );
  return { retired: [temporaryKey(id), ...prev.map((i) => i.s3_key)] };
}

export function photoKey(db: Db, me: Member, id: string) {
  return db.one<{ s3_key: string }>(
    `select s3_key from image_assets where id=$1 and status='ready' and (department_id is not null or member_id=$2 or $3 or ($4 and exists(select from members m where m.id=member_id and m.active and m.department_id=$5)))`,
    [id, me.id, me.admin, me.editor, me.department_id],
  );
}
