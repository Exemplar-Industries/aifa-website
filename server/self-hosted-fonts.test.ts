import { createServer, type Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { describe, expect, it } from "vitest";
import { googleFontHits, listTextFiles } from "./font-hosts.ts";

/**
 * Seam: source the site ships, plus the font files Vite copies from client/public
 * into dist/public, served with express.static. The production bundle itself is
 * scanned in page-shell-storage.test.ts, which already runs the one Vite build.
 * Catches a Google font host in source, a missing preload of the main Latin faces,
 * and a font file that is not actually served.
 * Misses a host assembled at runtime from fragments, and bytes inside non-text media.
 */

const SOURCE_ROOTS = ["client", "server", "shared", "scripts"].map(dir =>
  path.resolve(dir)
);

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

    const publicDir = path.resolve("client/public");
    expect(
      fs.existsSync(path.join(publicDir, "fonts")),
      "client/public/fonts"
    ).toBe(true);

    const indexHtml = fs.readFileSync(
      path.resolve("client/index.html"),
      "utf8"
    );
    const sheets = localFontStylesheets(SOURCE_ROOTS);
    expect(sheets.length).toBeGreaterThan(0);
    expect(indexHtml).toContain('href="/fonts/');

    let server: { base: string; close: () => Promise<void> } | undefined;
    try {
      // Vite copies client/public into dist/public unchanged. Serve that tree.
      server = await serveStatic(publicDir);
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

      const preloads = preloadHrefs(indexHtml);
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
    }
  });
});
