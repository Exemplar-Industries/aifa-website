import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { routeMetaDescription, routeStructuredData } from "../client/src/components/Seo";
import { routeSeoHead } from "./index";

// Seam: the head HTML routeSeoHead injects for crawlers, plus the client copies
// that overwrite those tags after JavaScript (Seo.tsx and PageMeta). Catches the
// description phrase and the productions Service block. Misses a proxy that
// rewrites HTML after this app.

const WORK_DESCRIPTION = "Animation and edtech or business consulting with Brandon Patino. Inquiries go to brandon@aifilmacademy.com.";
const CONTACT_DESCRIPTION = "Contact Brandon about an animation project or edtech and business consulting. The community and course are free on Skool.";
const SERVICE_DESCRIPTION = "For authors and book buyers: an animated pitch trailer for a book, character sheets, a storyboard, a lookbook, and a pitch deck for studio presentations.";

function metaContents(head: string): string[] {
  return [
    /<meta name="description" content="([^"]*)" \/>/,
    /<meta property="og:description" content="([^"]*)" \/>/,
    /<meta name="twitter:description" content="([^"]*)" \/>/,
  ].map((pattern) => {
    const match = head.match(pattern);
    if (!match) throw new Error(`missing ${pattern}`);
    return match[1];
  });
}

function pageMetaDescription(relativeFile: string): string {
  const source = readFileSync(path.resolve(import.meta.dirname, relativeFile), "utf8");
  const match = source.match(/<PageMeta[\s\S]*?\bdescription="([^"]*)"/);
  if (!match) throw new Error(`missing PageMeta description in ${relativeFile}`);
  return match[1];
}

function serviceNode(json: string): Record<string, unknown> | undefined {
  const parsed = JSON.parse(json) as { "@graph": Array<Record<string, unknown>> };
  return parsed["@graph"].find((node) => node["@type"] === "Service");
}

describe("work and contact meta descriptions", () => {
  it("no longer contains author animation", () => {
    const cases = [
      ["/work-with-brandon", WORK_DESCRIPTION, "../client/src/pages/WorkWithBrandon.tsx"],
      ["/contact", CONTACT_DESCRIPTION, "../client/src/pages/Contact.tsx"],
    ] as const;

    for (const [pathname, expected, pageFile] of cases) {
      const contents = metaContents(routeSeoHead(pathname));
      expect(contents).toHaveLength(3);
      for (const content of contents) {
        expect(content.toLowerCase()).not.toContain("author animation");
        expect(content).toBe(expected);
      }
      expect(routeMetaDescription(pathname).toLowerCase()).not.toContain("author animation");
      expect(routeMetaDescription(pathname)).toBe(expected);
      expect(pageMetaDescription(pageFile).toLowerCase()).not.toContain("author animation");
      expect(pageMetaDescription(pageFile)).toBe(expected);
    }
  });
});

describe("productions service schema", () => {
  it("renders a Service JSON-LD block", () => {
    const head = routeSeoHead("/productions");
    const match = head.match(/<script id="aifa-seo-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();
    const service = serviceNode(match?.[1] ?? "");
    expect(service).toMatchObject({
      "@type": "Service",
      name: "Animation for Authors: Trailers and Pitch Decks",
      description: SERVICE_DESCRIPTION,
      url: "https://www.aifilmacademy.com/productions",
      provider: {
        "@type": "Organization",
        name: "AI Film Academy",
        url: "https://www.aifilmacademy.com",
      },
    });
    expect(service).not.toHaveProperty("areaServed");
    expect(service).not.toHaveProperty("offers");
    expect(JSON.stringify(service)).not.toMatch(/price/i);

    const clientService = serviceNode(routeStructuredData("/productions"));
    expect(clientService).toMatchObject({
      "@type": "Service",
      name: "Animation for Authors: Trailers and Pitch Decks",
      description: SERVICE_DESCRIPTION,
      url: "https://www.aifilmacademy.com/productions",
      provider: {
        "@type": "Organization",
        name: "AI Film Academy",
        url: "https://www.aifilmacademy.com",
      },
    });
    expect(serviceNode(routeStructuredData("/faq"))).toBeUndefined();
  });
});
