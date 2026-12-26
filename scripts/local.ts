import EmbeddedPostgres from "embedded-postgres";
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import S3rver from "s3rver";
import { spawn } from "node:child_process";
import { provision } from "./provision";
import { startTestEdge } from "../tests/start-edge";
const test = process.argv.includes("--test");
const useEdge = test && process.argv.includes("--edge");
const root = test
  ? mkdtempSync(resolve(tmpdir(), "guri-browser-"))
  : resolve(".local/youth");
const testPort = "3213";
const origin = "http://127.0.0.1:" + (test ? testPort : 3212);
mkdirSync(root + "/s3", { recursive: true, mode: 0o700 });
if (!existsSync(root + "/key"))
  writeFileSync(root + "/key", randomBytes(24).toString("hex"), {
    mode: 0o600,
  });
const password = readFileSync(root + "/key", "utf8");
const port = test ? 54380 : 54384;
const pg = new EmbeddedPostgres({
  databaseDir: root + "/pg",
  port,
  user: "postgres",
  password,
  authMethod: "scram-sha-256",
  persistent: !test,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
});
const bucket = "guri-local";
const s3 = new S3rver({
  directory: root + "/s3",
  address: "127.0.0.1",
  port: test ? 4580 : 4582,
  silent: true,
  configureBuckets: [
    {
      name: bucket,
      configs: [
        "<CORSConfiguration><CORSRule><AllowedOrigin>" +
          origin +
          "</AllowedOrigin><AllowedOrigin>" +
          origin.replace("127.0.0.1", "localhost") +
          "</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>",
      ],
    },
  ],
});
if (!existsSync(root + "/pg/PG_VERSION")) await pg.initialise();
await pg.start();
let edge: Awaited<ReturnType<typeof startTestEdge>> | undefined;
try {
  const url = (user: string) =>
    "postgresql://" +
    user +
    ":" +
    password +
    "@127.0.0.1:" +
    port +
    "/postgres";
  await provision(url("postgres"), "김민재", "reading1234", password);
  if (useEdge) edge = await startTestEdge(url("postgres"));
  await s3.run();
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      test || process.argv.includes("--production") ? "start" : "dev",
      "--hostname",
      "127.0.0.1",
      "--port",
      test ? testPort : "3212",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        NEXT_PUBLIC_DATABASE_URL: edge ? "" : url("youth_app"),
        NEXT_PUBLIC_SUPABASE_URL: edge?.url ?? "",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: edge?.key ?? "",
        NEXT_PUBLIC_APP_ORIGIN: origin,
        NEXT_PUBLIC_LOCAL_DEMO: "1",
        NEXT_PUBLIC_AWS_REGION: "us-east-1",
        NEXT_PUBLIC_AWS_S3_BUCKET_NAME: bucket,
        NEXT_PUBLIC_AWS_ACCESS_KEY_ID: "S3RVER",
        NEXT_PUBLIC_AWS_SECRET_ACCESS_KEY: "S3RVER",
        NEXT_PUBLIC_AWS_ENDPOINT_URL_S3:
          "http://127.0.0.1:" + (test ? 4580 : 4582),
      },
    },
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => child.kill(signal));
  await new Promise<void>((res) => child.on("exit", () => res()));
} finally {
  await edge?.close();
  await s3.close().catch(() => {});
  await pg.stop();
}
