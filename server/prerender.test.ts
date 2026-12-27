import { createServer, type Server } from "http";
import fs from "node:fs";
import type { AddressInfo } from "net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PUBLIC_PRERENDER_PATHS } from "../shared/public-routes.ts";
import { renderPublicPage } from "../client/src/entry-server.tsx";
import { attachSpaDocuments, createApp } from "./index.ts";

/**
 * Seam: the HTML document returned for a public path before any browser JavaScript runs.
 * Catches an empty #root, a privacy policy that exists only in a lazy JS chunk, and a homepage
 * whose visible copy is only the short noscript blurb.
 * Misses pixel-level paint, hydration warnings in the browser, and analytics beacons firing.
 */

const REQUIRED_VISIBLE_TEXT: Record<(typeof PUBLIC_PRERENDER_PATHS)[number], readonly string[]> = {
  "/": ["Turn Impossible Ideas Into", "Premium Video."],
  "/free-video-training": ["How To Create a Premium", "High Ticket in 30 Days"],
  "/work-with-brandon": ["Work with Brandon Patino", "Author animation"],
  "/certification": ["Certification Test"],
  "/showcase": ["See Whats Possible"],
  "/productions": ["Done For You", "Productions."],
  "/resources": ["Build the plan.", "Then make the film."],
  "/resources/workflows/how-to-make-an-ai-film": ["Make an AI short film.", "Actually finish it."],
  "/resources/workflows/ai-character-consistency": ["Keep your AI character.", "The same person."],
  "/resources/templates/ai-storyboard-template": ["Build the shot list.", "Then make the film."],
  "/faq": ["FREQUENTLY ASKED QUESTIONS", "What is AI filmmaking?"],
  "/contact": ["Animation and consulting.", "brandon@aifilmacademy.com"],
  "/animation/animated-trailer-pitch-deck": ["Animated Trailer and Pitch Deck for Studio Presentations"],
  "/privacy": ["Who We Are", "Exemplar Industries, LLC", "Information We Collect", "Last updated: November 18, 2026"],
  "/terms": ["These Terms explain how the free AI Film Academy community"],
  "/refund-policy": ["Nothing to Refund", "There is nothing to refund for joining."],
  "/connect": ["Founder, AI Film Academy"],
  "/certification-status": ["Email not found"],
  "/membership/success": ["Welcome to the", "Academy."],
  "/cref": ["Character reference sheet"],
  "/genjam/character-sheet": ["Character reference sheet"],
  "/genjam/better-youth-timer": ["Workshop timer"],
  "/404": ["Page Not Found"],
};

function visibleText(html: string): string {
  const body = html.match(/<body\b[\s\S]*<\/body>/i)?.[0] ?? html;
  const withoutNonVisible = body
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ");
  const text = withoutNonVisible
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return text;
}

let server: Server;
let base = "";
const rendered = new Map<string, string>();

beforeAll(async () => {
  for (const pathname of PUBLIC_PRERENDER_PATHS) {
    rendered.set(pathname, await renderPublicPage(pathname));
  }
  const indexTemplate = fs.readFileSync(path.resolve("client/index.html"), "utf8");
  const app = createApp();
  attachSpaDocuments(app, indexTemplate, rendered);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 120_000);

afterAll(async () => {
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("prerendered public documents", () => {
  it("serves homepage copy in the raw HTML, outside noscript and script", async () => {
    const response = await fetch(`${base}/`);
    const html = await response.text();
    const text = visibleText(html);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/text\/html/);
    expect(text.length).toBeGreaterThan(800);
    expect(text).toContain("Turn Impossible Ideas Into");
    expect(text).toContain("Premium Video.");
    expect(text).toContain("Beginner friendly training");
    expect(html).toContain('class="homepage-shell min-h-screen bg-[#080808]"');
    expect(html).toContain("G-ZTN65345Q6");
    expect(html).toContain("2188313361918386");
    expect(html).toContain("w10b29r2r3");
    expect(html).toContain("https://www.googletagmanager.com/gtag/js?id=G-ZTN65345Q6");
    expect(html).toContain("https://connect.facebook.net/en_US/fbevents.js");
    expect(html).toContain("https://www.clarity.ms/tag/");
    expect(html).not.toContain('<div id="root"></div>');
    expect(html).not.toContain('<div id="root"><noscript>');
  });

  it("serves the privacy policy text in the raw HTML without executing JavaScript", async () => {
    const response = await fetch(`${base}/privacy`);
    const html = await response.text();
    const text = visibleText(html);

    expect(response.status).toBe(200);
    expect(text.length).toBeGreaterThan(2000);
    expect(text).toContain("Who We Are");
    expect(text).toContain("Exemplar Industries, LLC");
    expect(text).toContain("Information We Collect");
    expect(text).toContain("How We Use Information");
    expect(text).toContain("Your Privacy Choices");
    expect(text).toContain("Last updated: November 18, 2026");
    expect(text).toContain("brandon@aifilmacademy.com");
    expect(text).toContain(
      "These include Skool for the free community, email providers to deliver forms, training, notices, and member communications, and hosting and infrastructure providers to run the website.",
    );
    expect(text).not.toContain("n8n workflows");
    expect(html).toContain("<title>Privacy Policy | AI Film Academy</title>");
    expect(html).toContain('<meta name="robots" content="noindex,follow" />');
    expect(html).toContain('background:#080808');
    expect(html).not.toMatch(/<script[^>]+src="\/assets\/Privacy-/);
    expect(html).toContain("G-ZTN65345Q6");
    expect(html).toContain("2188313361918386");
    expect(html).toContain("w10b29r2r3");
  });

  it("serves substantial visible copy for every public prerender path", async () => {
    for (const pathname of PUBLIC_PRERENDER_PATHS) {
      const response = await fetch(`${base}${pathname}`);
      const html = await response.text();
      const text = visibleText(html);
      expect(response.status, pathname).toBe(200);
      const minimum = pathname === "/cref" || pathname === "/genjam/better-youth-timer" ? 80 : 400;
      expect(text.length, pathname).toBeGreaterThan(minimum);
      for (const phrase of REQUIRED_VISIBLE_TEXT[pathname]) {
        expect(text, `${pathname} missing ${phrase}`).toContain(phrase);
      }
      expect(html, pathname).toContain('id="root"');
      expect(html, pathname).not.toContain('<div id="root"></div>');
    }
  });

  it("redirects a trailing slash to the canonical public path", async () => {
    const slash = await fetch(`${base}/privacy/`, { redirect: "manual" });
    expect(slash.status).toBe(301);
    expect(slash.headers.get("location")).toBe("/privacy");

    const withQuery = await fetch(`${base}/work-with-brandon/?ref=creator`, { redirect: "manual" });
    expect(withQuery.status).toBe(301);
    expect(withQuery.headers.get("location")).toBe("/work-with-brandon?ref=creator");
  });

  it("returns the not-found copy for an unknown path and keeps a 404 status", async () => {
    const response = await fetch(`${base}/animation/not-a-page`);
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(visibleText(html)).toContain("Page Not Found");
    expect(html).toContain("G-ZTN65345Q6");
  });

  it("keeps work-with-brandon and contact forms in the initial HTML", async () => {
    const work = await fetch(`${base}/work-with-brandon`);
    const workHtml = await work.text();
    expect(work.status).toBe(200);
    expect(workHtml).toContain("<form");
    expect(visibleText(workHtml)).toContain("Work with Brandon Patino");

    const contact = await fetch(`${base}/contact`);
    const contactHtml = await contact.text();
    expect(contact.status).toBe(200);
    expect(contactHtml).toContain("<form");
    expect(contactHtml).toContain('aria-label="Bot verification"');
    expect(visibleText(contactHtml)).toContain("Animation and consulting.");
  });
});
