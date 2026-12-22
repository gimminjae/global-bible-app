import assert from "node:assert/strict";
import test from "node:test";
import { requestOrigin } from "../src/server/origin";

const configured = "http://127.0.0.1:3210";

test("같은 로컬 주소로 보낸 요청은 IP와 localhost 모두 허용한다", () => {
  for (const host of ["localhost:3210", "127.0.0.1:3210", "[::1]:3210"]) {
    const origin = "http://" + host;
    const headers = new Headers({
      host,
      origin,
      "sec-fetch-site": "same-origin",
    });
    assert.equal(requestOrigin(headers, configured), origin);
    assert.equal(requestOrigin(headers, "http://localhost:3210/"), origin);
  }
});

test("같은 포트의 외부 출처, 다른 포트, 호스트 불일치와 빈 출처를 거절한다", () => {
  for (const origin of [
    "http://evil.example:3210",
    "http://localhost.evil.example:3210",
    "http://localhost:3211",
    "https://localhost:3210",
    "http://127.0.0.1:3210",
    "http://localhost:3210/path",
    "null",
    "",
    "invalid",
  ]) {
    const headers = new Headers({
      host: "localhost:3210",
      origin,
      "x-forwarded-host": "127.0.0.1:3210",
    });
    assert.equal(requestOrigin(headers, configured), null);
  }
  assert.equal(
    requestOrigin(new Headers({ host: "localhost:3210" }), configured),
    null,
  );
  assert.equal(
    requestOrigin(
      new Headers({
        host: "127.0.0.1:3210",
        origin: configured,
        "sec-fetch-site": "cross-site",
      }),
      configured,
    ),
    null,
  );
});

test("운영 주소는 설정된 출처만 허용하고 HTTPS를 유지한다", () => {
  const site = "https://reading.example.org";
  const headers = new Headers({ host: "internal:3210", origin: site });
  assert.equal(
    requestOrigin(headers, " https://reading.example.org:443/ "),
    site,
  );
  for (const origin of [
    configured,
    "http://localhost:3210",
    "https://reading.example.org.evil.com",
    "http://reading.example.org",
  ]) {
    assert.equal(
      requestOrigin(new Headers({ origin, host: new URL(origin).host }), site),
      null,
    );
  }
});
