import { cookies } from "next/headers";
import { serverEnv } from "@/server/env";
import App from "@/components/app";
export default async function Page() {
  const session = (await cookies()).has("guri_youth_session");
  return (
    <App
      signedIn={session}
      demo={
        serverEnv("NEXT_PUBLIC_LOCAL_DEMO") === "1" &&
        serverEnv("NEXT_PUBLIC_AWS_S3_BUCKET_NAME") === "guri-local"
      }
    />
  );
}
