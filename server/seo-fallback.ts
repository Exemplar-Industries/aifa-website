/**
 * Crawler fallback for the React shell.
 *
 * The site is a single-page app, so the HTML a bot downloads has an empty <div id="root">: no heading,
 * no text and no links. Googlebot renders JavaScript, but AI crawlers (OAI-SearchBot, ClaudeBot,
 * PerplexityBot) and link discovery for new URLs work best with plain HTML. This builds a small
 * <noscript> block (heading, summary and the main internal links) that goes inside #root.
 * React replaces the contents of #root on load and browsers never show <noscript> when scripts run,
 * so visitors see no change.
 */

export type FallbackPage = {
  title: string;
  description: string;
};

export const FALLBACK_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/", label: "AI Film Academy home" },
  { href: "/free-video-training", label: "Free AI filmmaking training" },
  { href: "/resources", label: "Free AI filmmaking resources" },
  { href: "/resources/workflows/how-to-make-an-ai-film", label: "How to make an AI short film" },
  { href: "/resources/workflows/ai-character-consistency", label: "How to keep AI characters consistent" },
  { href: "/resources/templates/ai-storyboard-template", label: "AI storyboard template" },
  { href: "/certification", label: "AI filmmaking certification" },
  { href: "/showcase", label: "AI filmmaking showcase" },
  { href: "/faq", label: "Frequently asked questions" },
  { href: "/work-with-brandon", label: "Work with Brandon Patino" },
  { href: "/contact", label: "Contact AI Film Academy" },
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] || character
  ));
}

export function crawlFallbackHtml(page: FallbackPage): string {
  const heading = page.title.replace(/\s+\|\s+AI Film Academy$/, "");
  const links = FALLBACK_LINKS.map((link) => `<li><a href="${link.href}">${escapeHtml(link.label)}</a></li>`).join("");
  return `<noscript><main><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(page.description)}</p><nav aria-label="AI Film Academy"><ul>${links}</ul></nav></main></noscript>`;
}

const EMPTY_ROOT = '<div id="root"></div>';

/** Puts the fallback inside the empty React root. Returns the HTML unchanged if the root is not found. */
export function withCrawlFallback(html: string, page: FallbackPage): string {
  if (!html.includes(EMPTY_ROOT)) return html;
  return html.replace(EMPTY_ROOT, `<div id="root">${crawlFallbackHtml(page)}</div>`);
}
