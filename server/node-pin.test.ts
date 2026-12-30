import { createServer, type Server } from "http";
import fs from "node:fs";
import type { AddressInfo } from "net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./index.ts";

/**
 * Seam: repository Node pins (package.json engines, CI node-version, version files)
 * plus public HTTP responses from createApp.
 * Catches a pin that still allows Node below 22.24.0 or outside 22.x, a CI job
 * that hides the installed Node version, and a public body or header that leaks
 * the runtime Node version.
 * Misses whether Railpack's installer actually selected that version, and
 * private Railway build or startup logs.
 */

const repoRoot = path.resolve(import.meta.dirname, "..");
const FLOOR = { major: 22, minor: 24, patch: 0 } as const;
const REQUIRED_VERSIONS = ["22.24.0", "22.24.1", "22.99.0"] as const;
const FORBIDDEN_VERSIONS = ["22.23.9", "22.23.0", "22.0.0", "21.7.3", "23.0.0", "24.24.0"] as const;

type SemVer = { major: number; minor: number; patch: number };

function parseSemVer(value: string): SemVer {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unparseable Node version: ${value}`);
  }
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function compareSemVer(left: SemVer, right: SemVer): number {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  return left.patch - right.patch;
}

function parsePartialVersion(value: string): { major: number; minor?: number; patch?: number } {
  const match = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unparseable Node pin fragment: ${value}`);
  }
  const minor = match[2] === undefined || match[2] === "x" || match[2] === "*" ? undefined : Number(match[2]);
  const patch = match[3] === undefined || match[3] === "x" || match[3] === "*" ? undefined : Number(match[3]);
  return { major: Number(match[1]), minor, patch };
}

function satisfiesComparator(version: SemVer, comparator: string): boolean {
  const trimmed = comparator.trim();
  if (trimmed === "" || trimmed === "*" || trimmed === "x") return true;

  const opMatch = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(trimmed);
  if (!opMatch) {
    throw new Error(`Unparseable Node pin comparator: ${comparator}`);
  }
  const op = opMatch[1] ?? "=";
  const raw = opMatch[2].trim();

  if (/^\d+$/.test(raw) || /^\d+\.(x|\*)$/.test(raw) || /^\d+\.\d+(\.(x|\*))?$/.test(raw) || /^\d+\.\d+\.\d+$/.test(raw) || /^v?\d+(\.\d+){0,2}$/.test(raw)) {
    const partial = parsePartialVersion(raw);
    if (op === "=" || opMatch[1] === undefined) {
      if (partial.minor === undefined) return version.major === partial.major;
      if (partial.patch === undefined) return version.major === partial.major && version.minor === partial.minor;
      return version.major === partial.major && version.minor === partial.minor && version.patch === partial.patch;
    }
    const bound: SemVer = {
      major: partial.major,
      minor: partial.minor ?? 0,
      patch: partial.patch ?? 0,
    };
    const cmp = compareSemVer(version, bound);
    if (op === ">=") return cmp >= 0;
    if (op === ">") return cmp > 0;
    if (op === "<=") return cmp <= 0;
    if (op === "<") return cmp < 0;
  }

  throw new Error(`Unsupported Node pin comparator: ${comparator}`);
}

/** Independent of how the app or CI reads pins: npm-style ranges used in this repo. */
function pinAllows(pin: string, version: string): boolean {
  const parsed = parseSemVer(version);
  const clauses = pin.split("||").map((clause) => clause.trim()).filter(Boolean);
  if (clauses.length === 0) {
    throw new Error(`Empty Node pin`);
  }
  return clauses.some((clause) => {
    const trimmed = clause.trim();
    if (trimmed.startsWith("^")) {
      const partial = parsePartialVersion(trimmed.slice(1));
      if (parsed.major !== partial.major) return false;
      const floor: SemVer = { major: partial.major, minor: partial.minor ?? 0, patch: partial.patch ?? 0 };
      return compareSemVer(parsed, floor) >= 0;
    }
    if (trimmed.startsWith("~")) {
      const partial = parsePartialVersion(trimmed.slice(1));
      if (parsed.major !== partial.major) return false;
      if (partial.minor !== undefined && parsed.minor !== partial.minor) return false;
      const floor: SemVer = { major: partial.major, minor: partial.minor ?? 0, patch: partial.patch ?? 0 };
      return compareSemVer(parsed, floor) >= 0;
    }
    const comparators = trimmed.split(/\s+/).filter(Boolean);
    return comparators.every((comparator) => satisfiesComparator(parsed, comparator));
  });
}

function readIfExists(relativePath: string): string | null {
  const full = path.join(repoRoot, relativePath);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
}

function collectNodePins(): Array<{ source: string; pin: string }> {
  const pins: Array<{ source: string; pin: string }> = [];

  const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    engines?: { node?: string };
    volta?: { node?: string };
    devEngines?: { runtime?: { name?: string; version?: string } | Array<{ name?: string; version?: string }> };
  };
  if (packageJson.engines?.node) {
    pins.push({ source: "package.json engines.node", pin: packageJson.engines.node });
  }
  if (packageJson.volta?.node) {
    pins.push({ source: "package.json volta.node", pin: packageJson.volta.node });
  }
  const runtime = packageJson.devEngines?.runtime;
  const runtimes = Array.isArray(runtime) ? runtime : runtime ? [runtime] : [];
  for (const entry of runtimes) {
    if (entry.name === "node" && entry.version) {
      pins.push({ source: "package.json devEngines.runtime", pin: entry.version });
    }
  }

  for (const file of [".nvmrc", ".node-version"]) {
    const contents = readIfExists(file);
    if (contents) {
      pins.push({ source: file, pin: contents.trim() });
    }
  }

  const toolVersions = readIfExists(".tool-versions");
  if (toolVersions) {
    for (const line of toolVersions.split("\n")) {
      const match = /^nodejs\s+(\S+)/.exec(line.trim()) ?? /^node\s+(\S+)/.exec(line.trim());
      if (match) pins.push({ source: ".tool-versions", pin: match[1] });
    }
  }

  const miseToml = readIfExists("mise.toml") ?? readIfExists(".mise.toml");
  if (miseToml) {
    const match = /^\s*node\s*=\s*"([^"]+)"/m.exec(miseToml) ?? /^\s*node\s*=\s*'([^']+)'/m.exec(miseToml);
    if (match) pins.push({ source: "mise.toml", pin: match[1] });
  }

  const workflowsDir = path.join(repoRoot, ".github", "workflows");
  for (const name of fs.readdirSync(workflowsDir)) {
    if (!name.endsWith(".yml") && !name.endsWith(".yaml")) continue;
    const yaml = fs.readFileSync(path.join(workflowsDir, name), "utf8");
    for (const match of yaml.matchAll(/node-version:\s*["']?([^"'\n#]+?)["']?\s*$/gm)) {
      pins.push({ source: `.github/workflows/${name} node-version`, pin: match[1].trim() });
    }
    for (const match of yaml.matchAll(/node-version-file:\s*["']?([^"'\n#]+?)["']?\s*$/gm)) {
      const file = match[1].trim();
      const contents = readIfExists(file);
      if (contents === null) {
        throw new Error(`CI node-version-file ${file} is missing`);
      }
      if (file === "package.json") {
        const fromFile = JSON.parse(contents) as { engines?: { node?: string } };
        if (!fromFile.engines?.node) {
          throw new Error("package.json node-version-file has no engines.node");
        }
        pins.push({ source: `.github/workflows/${name} node-version-file`, pin: fromFile.engines.node });
      } else {
        pins.push({ source: `.github/workflows/${name} node-version-file ${file}`, pin: contents.trim() });
      }
    }
  }

  return pins;
}

describe("Node 22.24.0 floor", () => {
  it("keeps every repository Node pin on 22.x and at or above 22.24.0", () => {
    const pins = collectNodePins();
    expect(pins.length).toBeGreaterThan(0);

    const failures: string[] = [];
    for (const { source, pin } of pins) {
      for (const version of REQUIRED_VERSIONS) {
        if (!pinAllows(pin, version)) {
          failures.push(`${source} pin ${JSON.stringify(pin)} rejects required Node ${version}`);
        }
      }
      for (const version of FORBIDDEN_VERSIONS) {
        if (pinAllows(pin, version)) {
          failures.push(`${source} pin ${JSON.stringify(pin)} allows Node ${version}`);
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it("runs this suite on Node 22.24.0 or later within Node 22", () => {
    const current = parseSemVer(process.versions.node);
    expect(current.major).toBe(FLOOR.major);
    expect(compareSemVer(current, FLOOR)).toBeGreaterThanOrEqual(0);
  });

  it("prints the installed Node version in CI logs", () => {
    const ci = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");
    expect(ci).toMatch(/node (-v|--version)/);
  });
});

describe("public responses hide the Node version", () => {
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

  it("does not put the runtime Node version in /health or other public responses", async () => {
    const paths = ["/health", "/", "/about"];
    for (const pathname of paths) {
      const res = await fetch(`${base}${pathname}`, { redirect: "manual" });
      const body = await res.text();
      const headerBlob = [...res.headers.entries()].map(([key, value]) => `${key}: ${value}`).join("\n");
      expect(body).not.toContain(process.versions.node);
      expect(body).not.toContain(process.version);
      expect(headerBlob).not.toContain(process.versions.node);
      expect(headerBlob).not.toContain(process.version);
      expect(res.headers.get("x-powered-by")).toBeNull();
    }

    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
  });
});
