// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { renderPublicPage } from "./entry-server";

/**
 * Seam: Skool CTA hrefs in the live DOM after a prerendered page hydrates.
 * Catches a prerendered page opened with ?ref= whose links stay unattributed,
 * and a later in-site page that drops a ref already stored in the session.
 * Misses the Meta Pixel Lead payload and Skool links that are hardcoded outside the affiliate context.
 */

const SKOOL_ABOUT = "https://www.skool.com/aifilmacademy/about";
const REF = "creator-test";
const ATTRIBUTED = `${SKOOL_ABOUT}?ref=${REF}`;

function skoolLinks(): HTMLAnchorElement[] {
  return [...document.querySelectorAll<HTMLAnchorElement>(`a[href^="${SKOOL_ABOUT}"]`)];
}

async function hydrate(markup: string, path: string): Promise<void> {
  document.body.innerHTML = `<div id="root">${markup}</div>`;
  window.history.replaceState({}, "", path);
  const { hydrateRoot } = await import("react-dom/client");
  const { default: App } = await import("./App");
  const root = document.getElementById("root");
  if (!root) throw new Error("missing root");
  hydrateRoot(root, createElement(App));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

describe("affiliate ref on prerendered pages", () => {
  it("puts the URL ref on every Skool CTA after hydration and keeps it on the next page", async () => {
    window.matchMedia = () =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent() {
          return false;
        },
      }) as MediaQueryList;

    const homeMarkup = await renderPublicPage("/");
    const faqMarkup = await renderPublicPage("/faq");
    expect(homeMarkup).toContain(`href="${SKOOL_ABOUT}"`);
    expect(homeMarkup).not.toContain(`ref=${REF}`);

    await hydrate(homeMarkup, `/?ref=${REF}`);
    expect(document.querySelector("h1")?.textContent).toContain("Turn Impossible Ideas Into");
    const homeLinks = skoolLinks();
    expect(homeLinks.length).toBeGreaterThan(0);
    for (const link of homeLinks) expect(link.getAttribute("href")).toBe(ATTRIBUTED);
    expect(sessionStorage.getItem("aifa_ref")).toBe(REF);

    await hydrate(faqMarkup, "/faq");
    expect(document.querySelector("h1")?.textContent).toContain("FREQUENTLY ASKED QUESTIONS");
    const faqLinks = skoolLinks();
    expect(faqLinks.length).toBeGreaterThan(0);
    for (const link of faqLinks) expect(link.getAttribute("href")).toBe(ATTRIBUTED);
  });
});
