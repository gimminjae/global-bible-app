import "server-only";
import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { check, HttpError } from "./db";
import { MAX_IMAGE_BYTES as MAX, temporaryKey as tmp } from "./assets";
import { createStorage } from "./s3";
let store: ReturnType<typeof createStorage> | undefined;
function storage() {
  return (store ??= createStorage());
}
export async function presign(id: string, size: number, mime: string) {
  const { Bucket, client } = storage();
  const url = await getSignedUrl(
    client,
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
export async function processImage(
  id: string,
  asset: { size_bytes: number; key: string },
) {
  const { Bucket, client } = storage();
  const r = await client.send(new GetObjectCommand({ Bucket, Key: tmp(id) }));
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
  await client.send(
    new PutObjectCommand({
      Bucket,
      Key: asset.key,
      Body: encoded,
      ContentType: "image/webp",
    }),
  );
  return encoded.length;
}
export async function removeKeys(keys: string[]) {
  const { Bucket, client } = storage();
  for (const Key of keys.filter((k) => k.startsWith("guri-youth-bible/youth/")))
    await client
      .send(new DeleteObjectCommand({ Bucket, Key }))
      .catch(() => console.warn("사진 정리 재시도 필요"));
}
export async function photo(key: string) {
  check(key.startsWith("guri-youth-bible/youth/"));
  const { Bucket, client } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
    expiresIn: 180,
  });
}
