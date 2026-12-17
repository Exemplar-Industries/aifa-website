import fs from "fs";
import { normalizePublicPath } from "../shared/public-routes.ts";

const EMPTY_ROOT = '<div id="root"></div>';

/** Replaces the empty React root with prerendered markup. Leaves the shell unchanged if either piece is missing. */
export function injectPrerenderedRoot(html: string, markup: string): string {
  if (!markup || !html.includes(EMPTY_ROOT)) return html;
  return html.replace(EMPTY_ROOT, `<div id="root">${markup}</div>`);
}

export async function readPrerenderedPages(filePath: string): Promise<Map<string, string>> {
  let raw: string;
  try {
    raw = await fs.promises.readFile(filePath, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(`Missing prerendered pages at ${filePath}. Run the production build before starting the server.`);
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Prerendered pages at ${filePath} must be a path-to-html object.`);
  }

  const pages = new Map<string, string>();
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Prerendered page ${key} is empty.`);
    }
    pages.set(normalizePublicPath(key), value);
  }
  return pages;
}
