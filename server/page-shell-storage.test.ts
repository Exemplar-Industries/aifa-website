import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { googleFontHits } from "./font-hosts.ts";

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

/**
 * Seam: HTML the browser runs before the app — the production index.html Vite emits,
 * plus every HTML file copied from client/public into dist/public.
 * Catches an inline script that throws when storage access throws SecurityError
 * (Clarity records that as a JS error on every page).
 * Misses storage access inside bundled modules. Those are not this head-script bug.
 *
 * Storage is a throwing object rather than a missing global: browsers that block
 * storage still expose sessionStorage, and calling it raises SecurityError.
 */
function blockedStorage(): object {
  const deny = () => {
    throw new DOMException(
      "Failed to read from 'Storage': Access is denied for this document.",
      "SecurityError"
    );
  };
  return new Proxy(Object.create(null) as object, {
    get: deny,
    set: () => {
      deny();
      return false;
    },
  });
}

function inlineScripts(html: string): string[] {
  const scripts: string[] = [];
  for (const match of html.matchAll(SCRIPT_TAG)) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    if (!body.trim()) continue;
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type =
      /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase() ?? "";
    if (type === "module" || type.includes("json") || type === "importmap")
      continue;
    scripts.push(body);
  }
  return scripts;
}

function documentStub() {
  const existing = {
    async: false,
    src: "",
    parentNode: { insertBefore() {} },
    setAttribute() {},
    appendChild() {},
  };
  return {
    createElement: () => ({
      async: false,
      src: "",
      setAttribute() {},
      appendChild() {},
      parentNode: { insertBefore() {} },
    }),
    getElementsByTagName: () => [existing],
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    documentElement: { style: {} },
    head: { appendChild() {}, insertBefore() {} },
    body: { appendChild() {}, insertBefore() {}, style: {} },
    readyState: "loading",
    currentScript: null,
  };
}

function uncaughtStorageErrors(html: string): string[] {
  const scripts = inlineScripts(html);
  if (scripts.length === 0) return [];
  const sandbox: vm.Context = {
    console,
    URLSearchParams,
    Date,
    setTimeout,
    clearTimeout,
    document: documentStub(),
    navigator: { userAgent: "vitest" },
    location: {
      href: "https://www.aifilmacademy.com/productions",
      pathname: "/productions",
      search: "",
      hash: "",
      host: "www.aifilmacademy.com",
      origin: "https://www.aifilmacademy.com",
      replace() {},
      assign() {},
    },
    history: { replaceState() {}, pushState() {}, state: null },
    sessionStorage: blockedStorage(),
    localStorage: blockedStorage(),
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.top = sandbox;
  sandbox.parent = sandbox;
  const context = vm.createContext(sandbox);
  const errors: string[] = [];
  for (const script of scripts) {
    try {
      vm.runInContext(script, context, { timeout: 1000 });
    } catch (error) {
      const name = error instanceof Error ? error.name : "Error";
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${name}: ${message}`);
    }
  }
  return errors;
}

function listHtmlFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listHtmlFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".html")) found.push(full);
  }
  return found.sort();
}

describe("page shell when storage is blocked", () => {
  it("keeps a storage read that is already inside try/catch", () => {
    const html = `<script>try { sessionStorage.setItem("aifa_ref", "creator"); } catch (e) {}</script>`;
    expect(uncaughtStorageErrors(html)).toEqual([]);
  });

  it("reports SecurityError when an inline script touches storage with no try/catch", () => {
    const session = `<script>sessionStorage.getItem("ghpages_redirect");</script>`;
    const local = `<script>localStorage.setItem("k", "v");</script>`;
    expect(uncaughtStorageErrors(session).join("\n")).toContain(
      "SecurityError"
    );
    expect(uncaughtStorageErrors(local).join("\n")).toContain("SecurityError");
  });

  it("ships production HTML that does not throw", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "aifa-index-"));
    try {
      // publicDir is off so this does not copy the media library. Vite copies
      // client/public HTML into dist unchanged, so those files are checked below.
      await build({
        configFile: path.resolve("vite.config.ts"),
        mode: "production",
        publicDir: false,
        build: { outDir, emptyOutDir: true },
        logLevel: "error",
      });
      const builtIndexPath = path.join(outDir, "index.html");
      const pages: Array<{ name: string; html: string }> = [
        {
          name: "dist/public/index.html",
          html: fs.readFileSync(builtIndexPath, "utf8"),
        },
      ];
      for (const file of listHtmlFiles(path.resolve("client/public"))) {
        pages.push({
          name: path.relative(process.cwd(), file),
          html: fs.readFileSync(file, "utf8"),
        });
      }
      const failures = pages.flatMap(({ name, html }) =>
        uncaughtStorageErrors(html).map(error => `${name}: ${error}`)
      );
      expect(failures).toEqual([]);
      expect(googleFontHits([outDir])).toEqual([]);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
    // The production Vite build is the work. On green main run 49217230929 it took
    // 4296ms. On dce4355 CI killed it at Vitest's 5000ms default (reported 5458ms)
    // before these expects ran. Node 22.23.5, pnpm 10.4.1, and the frozen lockfile
    // were the same. 20s is headroom for that build, not a looser assertion.
  }, 20_000);
});
