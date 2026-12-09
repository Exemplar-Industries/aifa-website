import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { scanDirectory, scanText } from "./bundle-scan";

// Test values are assembled at run time so this file never contains a key-shaped literal.
const fakeStripe = ["sk", "live", "A1b2C3d4E5f6G7h8I9j0"].join("_");
const fakeGithub = "gh" + "p_" + "a".repeat(36);
const fakeWebhook = "https://example" + ".n8n.cloud/" + "webhook/" + "abcd1234-efgh-5678";
const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ role, iss: "supabase" })}.${"x".repeat(20)}`;

describe("bundle secret scan", () => {
  it("flags key-shaped strings and never returns the full value", () => {
    const text = `a=1;\nconst k="${fakeStripe}";\nconst g="${fakeGithub}";\nfetch("${fakeWebhook}")`;
    const findings = scanText(text, "assets/index.js");
    expect(findings.map((f) => f.rule).sort()).toEqual(["github-token", "n8n-webhook-url", "stripe-secret-or-restricted-key"]);
    expect(findings.find((f) => f.rule === "stripe-secret-or-restricted-key")?.line).toBe(2);
    for (const f of findings) {
      expect(f.sample).toMatch(/\.\.\.\(\d+ chars\)$/);
      expect(f.sample.length).toBeLessThan(24);
    }
  });

  it("allows Supabase anon JWTs but flags service_role", () => {
    expect(scanText(`k="${jwt("anon")}"`, "a.js")).toEqual([]);
    const findings = scanText(`k="${jwt("service_role")}"`, "a.js");
    expect(findings).toHaveLength(1);
    expect(findings[0].rule).toBe("jwt-role-service_role");
  });

  it("does not flag ordinary minified code", () => {
    const text = 'function a(e){return e.map(t=>t+"sk_"+1)}var s="skeleton_live_view";const x="AKIA_not_a_key";';
    expect(scanText(text, "a.js")).toEqual([]);
  });

  it("scans a directory recursively and ignores binary files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
    fs.mkdirSync(path.join(dir, "assets"));
    fs.writeFileSync(path.join(dir, "assets", "ok.js"), "console.log('hello')");
    fs.writeFileSync(path.join(dir, "assets", "leak.js"), `x="${fakeStripe}"`);
    fs.writeFileSync(path.join(dir, "logo.png"), Buffer.from(fakeStripe));
    const result = scanDirectory(dir);
    expect(result.files).toBe(2);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].file).toBe(path.join("assets", "leak.js"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
