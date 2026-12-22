import { S3Client } from "@aws-sdk/client-s3";
import { check } from "./db";

// Read at runtime on the server. Do not inline prefixed credentials into Next.js bundles.
export function createStorage(env = process.env, maxAttempts = 2) {
  const {
    NEXT_PUBLIC_AWS_REGION: region,
    NEXT_PUBLIC_AWS_S3_BUCKET_NAME: Bucket,
    NEXT_PUBLIC_AWS_ACCESS_KEY_ID: accessKeyId,
    NEXT_PUBLIC_AWS_SECRET_ACCESS_KEY: secretAccessKey,
    NEXT_PUBLIC_AWS_ENDPOINT_URL_S3: endpoint,
  } = env;
  check(Bucket && region, "사진 저장소가 설정되지 않았습니다.", 503);
  check(
    Boolean(accessKeyId) === Boolean(secretAccessKey),
    "S3 액세스 키와 비밀 키를 함께 설정해 주세요.",
    503,
  );
  const client = new S3Client({
    region,
    endpoint: endpoint || undefined,
    forcePathStyle: !!endpoint,
    // Without an explicit key pair, keep the SDK's IAM role provider.
    credentials:
      accessKeyId && secretAccessKey
        ? { accessKeyId, secretAccessKey }
        : undefined,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts,
  });
  return { Bucket, client };
}
