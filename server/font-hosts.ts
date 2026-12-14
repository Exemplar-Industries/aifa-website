import fs from "node:fs";
import path from "node:path";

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

export function listTextFiles(dir: string, found: string[]): void {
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

export function googleFontHits(roots: string[]): string[] {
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
