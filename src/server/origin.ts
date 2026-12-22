const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Validate the browser origin before accepting mutations or issuing a cookie. */
export function requestOrigin(headers: Headers, target: string): string | null {
  const source = headers.get("origin");
  if (
    !source ||
    source === "null" ||
    headers.get("sec-fetch-site") === "cross-site"
  )
    return null;

  try {
    const expected = new URL(target.trim());
    if (
      !["http:", "https:"].includes(expected.protocol) ||
      expected.username ||
      expected.password ||
      expected.pathname !== "/" ||
      expected.search ||
      expected.hash
    )
      return null;

    if (!loopback.has(expected.hostname))
      return source === expected.origin ? source : null;

    // Next.js can normalize loopback IPs to localhost. Keep the browser's actual
    // Host binding so one loopback site cannot POST to another.
    const caller = new URL(source);
    if (
      source !== caller.origin ||
      !loopback.has(caller.hostname) ||
      caller.protocol !== expected.protocol ||
      caller.port !== expected.port ||
      caller.host !== headers.get("host")?.toLowerCase()
    )
      return null;
    return source;
  } catch {
    return null;
  }
}
