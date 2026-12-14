import { createServer, type Server } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/**
 * Seam: files the site ships (client, server, shared, scripts) and the production
 * client build Vite emits, then served with express.static the way dist/public is.
 * Catches a Google font host in source or in that build, a missing preload of the
 * main Latin faces, and a font file that is not actually served.
 * Misses a host assembled at runtime from fragments, and bytes inside non-text
 * media under client/public.
 */

const GOOGLE_FONT_HOSTS = [
  "fonts." + "googleapis.com",
  "fonts." + "gstatic.com",
];

const TEXT_EXT = new Set([
  ".html",
  ".css",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".svg",
  ".md",
]);

const SOURCE_ROOTS = ["client", "server", "shared", "scripts"].map(dir =>
  path.resolve(dir)
);

function listTextFiles(dir: string, found: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === ".git"
    )
      continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listTextFiles(full, found);
    else if (TEXT_EXT.has(path.extname(entry.name).toLowerCase()))
      found.push(full);
  }
}

function googleFontHits(roots: string[]): string[] {
  const files: string[] = [];
  for (const root of roots) listTextFiles(root, files);
  const hits: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const host of GOOGLE_FONT_HOSTS) {
      if (text.includes(host))
        hits.push(`${path.relative(process.cwd(), file)} (${host})`);
    }
  }
  return hits;
}

function localFontStylesheets(roots: string[]): string[] {
  const files: string[] = [];
  for (const root of roots) listTextFiles(root, files);
  const hrefs = new Set<string>();
  const hrefRe = /href\s*=\s*["'](\/fonts\/[^"']+\.css)["']/g;
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(hrefRe)) hrefs.add(match[1]);
  }
  return [...hrefs].sort();
}

type Face = {
  family: string;
  style: string;
  weight: string;
  display: string;
  urls: string[];
  range: string;
};

function parseFaces(css: string): Face[] {
  const faces: Face[] = [];
  for (const match of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
    const body = match[1];
    const family =
      /font-family:\s*([^;]+)/.exec(body)?.[1]?.replace(/["']/g, "").trim() ??
      "";
    const style = /font-style:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? "normal";
    const weight = /font-weight:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? "400";
    const display = /font-display:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? "";
    const range = /unicode-range:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? "";
    const urls = [...body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(
      item => item[1].trim()
    );
    faces.push({ family, style, weight, display, urls, range });
  }
  return faces;
}

function weightCovers(spec: string, weight: number): boolean {
  const nums = spec.split(/\s+/).map(part => Number(part));
  if (nums.length === 0 || nums.some(num => Number.isNaN(num))) return false;
  if (nums.length === 1) return nums[0] === weight;
  return weight >= nums[0] && weight <= nums[1];
}

function rangeIncludes(range: string, codepoint: number): boolean {
  for (const part of range
    .split(",")
    .map(item => item.trim())
    .filter(Boolean)) {
    const match = /^U\+([0-9A-Fa-f]+)(?:-([0-9A-Fa-f]+))?$/.exec(part);
    if (!match) continue;
    const start = Number.parseInt(match[1], 16);
    const end = match[2] ? Number.parseInt(match[2], 16) : start;
    if (codepoint >= start && codepoint <= end) return true;
  }
  return false;
}

function hasFace(
  faces: Face[],
  family: string,
  style: string,
  weight: number
): boolean {
  return faces.some(
    face =>
      face.family === family &&
      face.style === style &&
      face.display === "swap" &&
      weightCovers(face.weight, weight)
  );
}

function preloadHrefs(html: string): string[] {
  const hrefs: string[] = [];
  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    const link = tag[0];
    if (!/\brel\s*=\s*["']preload["']/i.test(link)) continue;
    if (!/\bas\s*=\s*["']font["']/i.test(link)) continue;
    if (!/\bcrossorigin\b/i.test(link)) continue;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(link)?.[1] ?? "";
    hrefs.push(href);
  }
  return hrefs;
}

async function serveStatic(
  root: string
): Promise<{ base: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.static(root));
  const server: Server = createServer(app);
  await new Promise<void>(resolve =>
    server.listen(0, "127.0.0.1", () => resolve())
  );
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => server.close(() => resolve())),
  };
}

describe("self-hosted fonts", () => {
  it("keeps visitor font requests on this origin and serves the files", async () => {
    expect(googleFontHits(SOURCE_ROOTS)).toEqual([]);

    const fontsDir = path.resolve("client/public/fonts");
    expect(fs.existsSync(fontsDir), "client/public/fonts").toBe(true);

    const publicDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "aifa-font-public-")
    );
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "aifa-font-build-"));
    fs.cpSync(fontsDir, path.join(publicDir, "fonts"), { recursive: true });

    let server: { base: string; close: () => Promise<void> } | undefined;
    try {
      await build({
        configFile: path.resolve("vite.config.ts"),
        mode: "production",
        publicDir,
        build: { outDir, emptyOutDir: true },
        logLevel: "error",
      });
      expect(googleFontHits([outDir])).toEqual([]);

      const builtIndex = fs.readFileSync(
        path.join(outDir, "index.html"),
        "utf8"
      );
      const sheets = [
        ...new Set([
          ...localFontStylesheets(SOURCE_ROOTS),
          ...localFontStylesheets([outDir]),
        ]),
      ];
      expect(sheets.length).toBeGreaterThan(0);
      expect(builtIndex).toContain('href="/fonts/');

      server = await serveStatic(outDir);
      const cssParts: string[] = [];
      for (const href of sheets) {
        const res = await fetch(`${server.base}${href}`);
        expect(res.status, href).toBe(200);
        expect(res.headers.get("content-type") ?? "").toContain("text/css");
        cssParts.push(await res.text());
      }
      const faces = cssParts.flatMap(css => parseFaces(css));
      expect(faces.length).toBeGreaterThan(0);
      expect(faces.every(face => face.display === "swap")).toBe(true);

      expect(hasFace(faces, "Bebas Neue", "normal", 400)).toBe(true);
      for (const weight of [300, 400, 500, 600, 700]) {
        expect(
          hasFace(faces, "DM Sans", "normal", weight),
          `DM Sans ${weight}`
        ).toBe(true);
      }
      expect(hasFace(faces, "DM Sans", "italic", 400)).toBe(true);
      expect(hasFace(faces, "JetBrains Mono", "normal", 400)).toBe(true);
      expect(hasFace(faces, "JetBrains Mono", "normal", 500)).toBe(true);
      for (const weight of [400, 500, 700, 900]) {
        expect(
          hasFace(faces, "Montserrat", "normal", weight),
          `Montserrat ${weight}`
        ).toBe(true);
      }

      const preloads = preloadHrefs(builtIndex);
      expect(
        preloads.every(
          href => href.startsWith("/fonts/") && href.endsWith(".woff2")
        )
      ).toBe(true);
      const latin = faces.filter(face => rangeIncludes(face.range, 0x41));
      for (const required of [
        { family: "Bebas Neue", style: "normal", weight: 400 },
        { family: "DM Sans", style: "normal", weight: 400 },
        { family: "JetBrains Mono", style: "normal", weight: 400 },
      ]) {
        const matched = latin.some(
          face =>
            face.family === required.family &&
            face.style === required.style &&
            weightCovers(face.weight, required.weight) &&
            face.urls.some(url => preloads.includes(url))
        );
        expect(matched, `preload ${required.family}`).toBe(true);
      }

      const fontUrls = [...new Set(faces.flatMap(face => face.urls))];
      expect(fontUrls.length).toBeGreaterThan(0);
      for (const url of fontUrls) {
        expect(url.startsWith("/fonts/"), url).toBe(true);
        const res = await fetch(`${server.base}${url}`);
        expect(res.status, url).toBe(200);
        expect(res.headers.get("content-type") ?? "", url).toContain(
          "font/woff2"
        );
        const bytes = Buffer.from(await res.arrayBuffer());
        expect(bytes.subarray(0, 4).toString("ascii"), url).toBe("wOF2");
      }
    } finally {
      await server?.close();
      fs.rmSync(publicDir, { recursive: true, force: true });
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  }, 120_000);
});
