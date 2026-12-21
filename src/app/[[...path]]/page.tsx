import { cookies } from "next/headers";
import App from "@/components/app";
export default async function Page() {
  const session = (await cookies()).has("guri_session");
  return (
    <App
      signedIn={session}
      demo={
        process.env.LOCAL_DEMO === "1" &&
        process.env.AWS_S3_BUCKET_NAME === "guri-local"
      }
    />
  );
}
