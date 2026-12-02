import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./index.ts";

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer(createApp());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function expectSecurityHeaders(headers: Headers) {
  expect(headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
  expect(headers.get("x-content-type-options")).toBe("nosniff");
  expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
  expect(headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
  expect(headers.get("content-security-policy-report-only")).toContain("default-src 'self'");
  expect(headers.get("x-powered-by")).toBeNull();
}

describe("security headers", () => {
  it("are set on API responses", async () => {
    const res = await fetch(`${base}/health`);
    expectSecurityHeaders(res.headers);
  });

  it("are set on the bare-domain redirect too", async () => {
    const res = await fetch(`${base}/about?x=1`, { headers: { "x-forwarded-host": "aifilmacademy.com" }, redirect: "manual" });
    expect(res.status).toBe(301);
    expectSecurityHeaders(res.headers);
  });

  it("enforced CSP only carries non-breaking directives", async () => {
    const res = await fetch(`${base}/health`);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).not.toContain("script-src");
    expect(csp).not.toContain("default-src");
  });
});
