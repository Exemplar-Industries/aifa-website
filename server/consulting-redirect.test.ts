import { createServer, type Server } from "http";
import { readFileSync } from "fs";
import type { AddressInfo } from "net";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./index.ts";

// Seam: GET on the Express app (status + Location). Catches the public redirect
// contract. Misses a client-side navigation that never requests the server.
// Seam: client/public/sitemap.xml, the file copied into the production build.
// There is no separate sitemap generator. Catches a published /consulting URL.
// Misses a sitemap hosted outside this file.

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

describe("consulting redirect", () => {
  it("sends GET /consulting to /work-with-brandon with a permanent redirect", async () => {
    const res = await fetch(`${base}/consulting`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/work-with-brandon");
  });

  it("keeps a subpath and query string on the way to /work-with-brandon", async () => {
    const res = await fetch(`${base}/consulting/studio/brief?ref=partner&utm=spring`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/work-with-brandon/studio/brief?ref=partner&utm=spring");

    const queryOnly = await fetch(`${base}/consulting?ref=partner`, { redirect: "manual" });
    expect(queryOnly.status).toBe(301);
    expect(queryOnly.headers.get("location")).toBe("/work-with-brandon?ref=partner");
  });

  it("omits /consulting from the sitemap and still lists /work-with-brandon", () => {
    const sitemap = readFileSync(path.resolve(import.meta.dirname, "../client/public/sitemap.xml"), "utf8");
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locs.some((loc) => loc === "https://www.aifilmacademy.com/consulting" || loc.startsWith("https://www.aifilmacademy.com/consulting/"))).toBe(false);
    expect(locs).toContain("https://www.aifilmacademy.com/work-with-brandon");
  });
});
