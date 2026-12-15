import { createServer, type Server } from "http";
import fs from "node:fs";
import type { AddressInfo } from "net";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AnimatedTrailerPitchDeck from "../client/src/pages/AnimatedTrailerPitchDeck.tsx";
import { attachSpaDocuments, createApp } from "./index.ts";

/**
 * Seam: the HTML document this route returns before JavaScript runs.
 * Catches a 404, a wrong title, description, canonical, or JSON-LD block.
 * Misses how the page looks after React paints, and clicks on the buttons.
 */

const PAGE_PATH = "/animation/animated-trailer-pitch-deck";
const PAGE_URL = "https://www.aifilmacademy.com/animation/animated-trailer-pitch-deck";
const TITLE = "Animated Trailer and Pitch Deck for Studios | AIFA";
const DESCRIPTION =
  "A 2 to 3 minute animated trailer, character sheets, a storyboard and a custom pitch deck, built in stages for studio presentations.";

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Service",
      "@id": `${PAGE_URL}#service`,
      name: "Animated Trailer and Pitch Deck for Studio Presentations",
      serviceType: "Animated trailer production",
      description:
        "A 2 to 3 minute animated trailer, character sheets, a storyboard and an optional custom pitch deck, built in stages for studio presentations.",
      url: PAGE_URL,
      provider: {
        "@type": "Organization",
        name: "AI Film Academy",
        url: "https://www.aifilmacademy.com/",
      },
      areaServed: "Worldwide",
      audience: {
        "@type": "Audience",
        audienceType: "Authors, producers and storytellers pitching a story for animation",
      },
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Animated trailer and pitch deck packages",
        itemListElement: [
          {
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: "Animated trailer with character sheets and storyboard" },
          },
          {
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: "Animated trailer with custom pitch deck" },
          },
        ],
      },
    },
    {
      "@type": "FAQPage",
      "@id": `${PAGE_URL}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "What is an animated pitch trailer?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "It's a short animated film, usually 2 to 3 minutes, made to pitch a story to studios, producers or publishers. It shows your characters and world in motion instead of only describing them.",
          },
        },
        {
          "@type": "Question",
          name: "Do I need a finished script?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. Your book, manuscript or series idea is enough to start. We write the trailer script together in the first stage.",
          },
        },
        {
          "@type": "Question",
          name: "Why do character sheets and the storyboard come before animation?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Because they keep the characters and shots consistent. Once the designs and the storyboard are approved, the animation follows a plan you already signed off on.",
          },
        },
        {
          "@type": "Question",
          name: "How many revisions do I get?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Each trailer stage gets an initial draft and two rounds of revisions, with your approval before moving forward.",
          },
        },
        {
          "@type": "Question",
          name: "Can I get the pitch deck without the trailer?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "The pitch deck is an optional add-on to the animated trailer, and it's designed to match the trailer. If you have a different need, tell me on the inquiry form and I'll let you know what fits.",
          },
        },
        {
          "@type": "Question",
          name: "How long does it take?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "It depends on the scope. I'll confirm the timeline with you before work begins.",
          },
        },
      ],
    },
  ],
};

let server: Server;
let base = "";

beforeAll(async () => {
  const indexTemplate = fs.readFileSync(path.resolve("client/index.html"), "utf8");
  const app = createApp();
  attachSpaDocuments(app, indexTemplate);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  for (const match of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    blocks.push(JSON.parse(match[1] ?? ""));
  }
  return blocks;
}

describe("animated trailer and pitch deck landing page", () => {
  it("returns the studio page with the title, description, canonical, and Service plus FAQPage JSON-LD", async () => {
    const response = await fetch(`${base}${PAGE_PATH}`);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain(`<title>${TITLE}</title>`);
    expect(html).toContain(`<meta name="description" content="${DESCRIPTION}" />`);
    expect(html).toContain(`<link rel="canonical" href="${PAGE_URL}" />`);
    expect(html).toContain(`<meta property="og:title" content="${TITLE}" />`);
    expect(html).toContain(`<meta property="og:description" content="${DESCRIPTION}" />`);
    expect(html).toContain(`<meta property="og:url" content="${PAGE_URL}" />`);
    expect(html.toLowerCase()).not.toContain("lookbook");

    const blocks = jsonLdBlocks(html);
    const serviceGraph = blocks.find((block) => {
      if (!block || typeof block !== "object" || !("@graph" in block)) return false;
      const graph = (block as { "@graph"?: unknown })["@graph"];
      return Array.isArray(graph) && graph.some((node) => (node as { "@type"?: string })["@type"] === "Service");
    });
    expect(serviceGraph).toEqual(JSON_LD);
    const graph = (serviceGraph as { "@graph": Array<{ "@type": string; url?: string; "@id": string }> })["@graph"];
    expect(graph.map((node) => node["@type"])).toEqual(["Service", "FAQPage"]);
    expect(graph[0]?.url).toBe(PAGE_URL);
    expect(graph[0]?.["@id"]).toBe(`${PAGE_URL}#service`);
    expect(graph[1]?.["@id"]).toBe(`${PAGE_URL}#faq`);
  });

  it("leaves the productions and work-with-brandon documents on their current titles", async () => {
    const productions = await fetch(`${base}/productions`);
    const productionsHtml = await productions.text();
    expect(productions.status).toBe(200);
    expect(productionsHtml).toContain("<title>Animation for Authors: Trailers and Pitch Decks | AI Film Academy</title>");
    expect(productionsHtml).toContain('<link rel="canonical" href="https://www.aifilmacademy.com/productions" />');

    const work = await fetch(`${base}/work-with-brandon`);
    const workHtml = await work.text();
    expect(work.status).toBe(200);
    expect(workHtml).toContain("<title>Work with Brandon Patino | AI Film Academy</title>");
    expect(workHtml).toContain('<link rel="canonical" href="https://www.aifilmacademy.com/work-with-brandon" />');

    const missing = await fetch(`${base}/animation/not-a-page`);
    expect(missing.status).toBe(404);
  });
});

const SITEMAP_LOCS_BEFORE = [
  "https://www.aifilmacademy.com/",
  "https://www.aifilmacademy.com/free-video-training",
  "https://www.aifilmacademy.com/work-with-brandon",
  "https://www.aifilmacademy.com/certification",
  "https://www.aifilmacademy.com/showcase",
  "https://www.aifilmacademy.com/productions",
  "https://www.aifilmacademy.com/resources",
  "https://www.aifilmacademy.com/resources/workflows/how-to-make-an-ai-film",
  "https://www.aifilmacademy.com/resources/workflows/ai-character-consistency",
  "https://www.aifilmacademy.com/resources/templates/ai-storyboard-template",
  "https://www.aifilmacademy.com/faq",
  "https://www.aifilmacademy.com/contact",
];

describe("animated trailer and pitch deck sitemap entry", () => {
  it("adds this route and leaves the existing sitemap locations in place", () => {
    const xml = fs.readFileSync(path.resolve("client/public/sitemap.xml"), "utf8");
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locs).toEqual([...SITEMAP_LOCS_BEFORE, PAGE_URL]);
  });
});

describe("animated trailer and pitch deck page copy", () => {
  it("renders the studio pitch copy, the package and inquiry buttons, and no lookbook", () => {
    const html = renderToStaticMarkup(createElement(AnimatedTrailerPitchDeck));
    expect(html).toContain("Animated Trailer and Pitch Deck for Studio Presentations");
    expect(html).toContain("See animation packages");
    expect(html).toContain('href="/productions"');
    expect(html).toContain("Request an animation project");
    expect(html).toContain('href="/productions#production-inquiry"');
    expect(html).toContain("animation page");
    expect(html).toContain("Work Directly with Brandon");
    expect(html).toContain('href="/work-with-brandon"');
    expect(html).toContain("free AI Film Academy community");
    expect(html).toContain('href="https://www.skool.com/aifilmacademy/about"');
    expect(html).toContain("Want to learn AI filmmaking yourself?");
    expect(html.toLowerCase()).not.toContain("lookbook");
    expect(html).not.toContain("$");
    expect(html).not.toMatch(/\b\d+\s+to\s+\d+\s+days\b/i);

    const app = fs.readFileSync(path.resolve("client/src/App.tsx"), "utf8");
    expect(app).toContain('path={"/animation/animated-trailer-pitch-deck"}');
  });
});
