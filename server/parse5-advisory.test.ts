import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Seam: resolved parse5 versions in pnpm-lock.yaml, plus HTML parsing through
 * the streamdown parents that currently pull parse5 (hast-util-from-html and
 * hast-util-raw).
 * Catches GHSA-wp8c-jm64-5g84 / CVE-2026-133245 remaining in the lockfile, a
 * patched parser that no longer builds a normal document, and a parser that
 * still throws on two consecutive low surrogates.
 * Misses browser paint, streamdown markdown rendering, and advisories in
 * packages other than parse5.
 */

const repoRoot = path.resolve(import.meta.dirname, "..");
const lockfilePath = path.join(repoRoot, "pnpm-lock.yaml");

/** Advisory range: parse5 >=7.0.0 <8.1.1. Independent of how pnpm writes the lockfile. */
function isVulnerableParse5(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) {
    throw new Error(`Unparseable parse5 version: ${version}`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (major < 7) return false;
  if (major > 8) return false;
  if (major === 7) return true;
  if (minor < 1) return true;
  if (minor > 1) return false;
  return patch < 1;
}

function resolvedParse5Versions(lockfile: string): string[] {
  const versions = new Set<string>();
  for (const match of lockfile.matchAll(/^ {2}parse5@([^:\s]+):/gm)) {
    versions.add(match[1]);
  }
  for (const match of lockfile.matchAll(/^\s+parse5: (\d+\.\d+\.\d+)\s*$/gm)) {
    versions.add(match[1]);
  }
  return [...versions].sort();
}

function findInstalledPackage(name: string): string {
  const pnpmDir = path.join(repoRoot, "node_modules", ".pnpm");
  const prefix = `${name}@`;
  const matches = fs
    .readdirSync(pnpmDir)
    .filter(entry => entry.startsWith(prefix) && !entry.startsWith(`${name}-`));
  if (matches.length === 0) {
    throw new Error(`Installed package not found: ${name}`);
  }
  matches.sort();
  return path.join(pnpmDir, matches[matches.length - 1], "node_modules", name);
}

async function importFromPackage(packageDir: string, specifier: string) {
  const require = createRequire(path.join(packageDir, "package.json"));
  const resolved = require.resolve(specifier);
  return import(pathToFileURL(resolved).href);
}

describe("parse5 advisory GHSA-wp8c-jm64-5g84", () => {
  it("resolves every lockfile parse5 outside the vulnerable range >=7.0.0 <8.1.1", () => {
    const lockfile = fs.readFileSync(lockfilePath, "utf8");
    const versions = resolvedParse5Versions(lockfile);

    expect(versions.length).toBeGreaterThan(0);
    expect(versions.filter(isVulnerableParse5)).toEqual([]);
  });

  it("still parses ordinary HTML through the streamdown parse5 parents", async () => {
    const fromHtmlDir = findInstalledPackage("hast-util-from-html");
    const rawDir = findInstalledPackage("hast-util-raw");
    const { fromHtml } = (await importFromPackage(
      fromHtmlDir,
      "hast-util-from-html"
    )) as {
      fromHtml: (
        value: string,
        options?: { fragment?: boolean }
      ) => {
        type: string;
        children: Array<{
          type: string;
          tagName?: string;
          children?: Array<{
            type: string;
            value?: string;
            tagName?: string;
            children?: unknown[];
          }>;
        }>;
      };
    };
    const { raw } = (await importFromPackage(rawDir, "hast-util-raw")) as {
      raw: (tree: {
        type: "root";
        children: Array<{ type: "raw"; value: string }>;
      }) => {
        type: string;
        children: Array<{
          type: string;
          tagName?: string;
          children?: Array<{ type: string; value?: string }>;
        }>;
      };
    };

    const document = fromHtml("<p>Hello <strong>world</strong></p>", {
      fragment: true,
    });
    expect(document.type).toBe("root");
    const paragraph = document.children[0];
    expect(paragraph?.type).toBe("element");
    expect(paragraph?.tagName).toBe("p");
    expect(paragraph?.children?.[0]).toMatchObject({
      type: "text",
      value: "Hello ",
    });
    expect(paragraph?.children?.[1]).toMatchObject({
      type: "element",
      tagName: "strong",
    });

    const reparsed = raw({
      type: "root",
      children: [{ type: "raw", value: "<p>Hello <strong>world</strong></p>" }],
    });
    expect(reparsed.children[0]).toMatchObject({
      type: "element",
      tagName: "p",
    });
  });

  it("parses consecutive low surrogates without throwing", async () => {
    const fromHtmlDir = findInstalledPackage("hast-util-from-html");
    const parse5 = (await importFromPackage(fromHtmlDir, "parse5")) as {
      parse: (html: string) => { nodeName: string };
    };
    const payload = "\uDC00\uDC00";

    expect(() => parse5.parse(`<p>Hello</p>${payload}`)).not.toThrow();
    expect(parse5.parse("<p>Hello</p>").nodeName).toBe("#document");
  });
});
