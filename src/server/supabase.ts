import { HttpError, check, assertYouthProject } from "./db";
import type { Action } from "./actions";

export function supabaseConfig(env = process.env) {
  const address = env.NEXT_PUBLIC_SUPABASE_URL?.trim().replaceAll("\\", "");
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!address && !key) return null;
  check(
    address && key && key.startsWith("sb_publishable_"),
    "Supabase URL과 공개 키를 모두 설정해 주세요.",
    503,
  );
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new HttpError(503, "Supabase URL을 확인해 주세요.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  // The embedded demo must never send its sample credentials to a real project.
  if (env.NEXT_PUBLIC_LOCAL_DEMO === "1" && !local) return null;
  check(
    (url.protocol === "https:" || (local && url.protocol === "http:")) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash,
    "Supabase 프로젝트 URL을 확인해 주세요.",
    503,
  );
  assertYouthProject(url.href);
  return { url: url.origin, key };
}

export type SupabaseConfig = NonNullable<ReturnType<typeof supabaseConfig>>;

export async function callSupabase(
  config: SupabaseConfig,
  request: Action,
): Promise<unknown> {
  const response = await fetch(config.url + "/functions/v1/youth-api", {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify(request),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  }).catch(() => {
    throw new HttpError(
      503,
      "Supabase에 연결할 수 없습니다. URL과 네트워크를 확인해 주세요.",
    );
  });
  const payload = await response.json().catch(() => null);
  if (response.status === 404 && payload?.code === "NOT_FOUND") {
    throw new HttpError(
      503,
      "Supabase 프로젝트에 youth-api 함수가 없습니다. 먼저 함수를 배포해 주세요.",
    );
  }
  if (!response.ok) {
    if (typeof payload?.error === "string" && payload.app === "youth-api")
      throw new HttpError(response.status, payload.error);
    throw new HttpError(
      503,
      response.status === 401 || response.status === 403
        ? "Supabase 공개 키와 youth-api의 JWT 설정을 확인해 주세요."
        : "Supabase 함수 응답을 확인해 주세요.",
    );
  }
  check(
    payload?.app === "youth-api" && "data" in payload,
    "Supabase 함수 응답 형식이 올바르지 않습니다.",
    502,
  );
  return payload.data;
}
