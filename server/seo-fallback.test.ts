import { describe, expect, it } from "vitest";
import { FALLBACK_LINKS, crawlFallbackHtml, withCrawlFallback } from "./seo-fallback";

const page = {
  title: "Free AI Filmmaking Training | AI Film Academy",
  description: "Watch free AI filmmaking training & learn the workflow.",
};

describe("crawl fallback", () => {
  it("renders one h1 from the page title without the brand suffix", () => {
    const html = crawlFallbackHtml(page);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain("<h1>Free AI Filmmaking Training</h1>");
    expect(html).toContain("Watch free AI filmmaking training &amp; learn the workflow.");
  });

  it("links every key public page with a root-relative URL", () => {
    const html = crawlFallbackHtml(page);
    for (const link of FALLBACK_LINKS) expect(html).toContain(`href="${link.href}"`);
    expect(html).toContain('href="/resources"');
    expect(html).toContain('href="/certification"');
    expect(html).toContain('href="/contact"');
  });

  it("escapes markup in titles and descriptions", () => {
    const html = crawlFallbackHtml({ title: "<script>x<\/script> | AI Film Academy", description: '"quoted" <b>' });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).toContain("&quot;quoted&quot; &lt;b&gt;");
  });

  it("wraps the fallback in noscript inside the empty root only", () => {
    const shell = '<body><div id="root"></div></body>';
    const out = withCrawlFallback(shell, page);
    expect(out).toMatch(/<div id="root"><noscript>.*<\/noscript><\/div>/);
    expect(withCrawlFallback("<body></body>", page)).toBe("<body></body>");
  });
});
