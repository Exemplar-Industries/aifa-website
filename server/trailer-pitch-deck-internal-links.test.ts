import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AffiliateLinkProvider } from "../client/src/contexts/AffiliateLinkContext.tsx";
import Home from "../client/src/pages/Home.tsx";
import Productions from "../client/src/pages/Productions.tsx";
import { ANIMATED_TRAILER_PITCH_DECK_PATH } from "../shared/animated-trailer-pitch-deck.ts";

/**
 * Seam: the HTML each page renders for a visitor.
 * Catches a missing link, the wrong destination, or link text that says author animation.
 * Misses layout after CSS, and a click that never reaches the destination page.
 */

const LINK_HREF = `href="${ANIMATED_TRAILER_PITCH_DECK_PATH}"`;
const HOME_LINK_TEXT = "See the animation trailer and pitch deck";
const PRODUCTIONS_LINK_TEXT = "See the animation trailer and pitch deck";

function renderPage(page: ReactNode): string {
  return renderToStaticMarkup(page);
}

function linkMarkup(html: string, text: string): string {
  const escapedHref = LINK_HREF.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedText = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<a\\b[^>]*${escapedHref}[^>]*>[\\s\\S]*?${escapedText}[\\s\\S]*?</a>`);
  const match = html.match(pattern);
  return match?.[0] ?? "";
}

describe("internal links to the animated trailer and pitch deck", () => {
  it("links the home page to the animation trailer and pitch deck without changing the hero", () => {
    const html = renderPage(createElement(AffiliateLinkProvider, null, createElement(Home)));

    expect(html).toContain("Turn Impossible Ideas Into");
    expect(html).toContain("Premium Video.");
    expect(html).toContain("Beginner friendly training to help you create a premium AI portfolio for high ticket creative work.");
    expect(html).toContain("Need an animated trailer or pitch deck for your book?");
    expect(html).toContain("See our animation services");
    expect(html).toContain('href="/productions"');

    const link = linkMarkup(html, HOME_LINK_TEXT);
    expect(link).toContain(LINK_HREF);
    expect(link).toContain(HOME_LINK_TEXT);
    expect(link.toLowerCase()).toContain("animation");
    expect(link.toLowerCase()).not.toContain("author animation");
    expect(link).not.toMatch(/[—–]/);
    expect(link).not.toContain("$");
  });

  it("links the productions page to the animation trailer and pitch deck without rewriting existing copy", () => {
    const html = renderPage(createElement(Productions));

    expect(html).toContain("Done For You");
    expect(html).toContain("Productions.");
    expect(html).toContain("Work with our in house studio on author animation, from the brief through the final piece.");
    expect(html).toContain("Production, workshops, and consulting now start on");
    expect(html).toContain("This page keeps the production steps.");

    const link = linkMarkup(html, PRODUCTIONS_LINK_TEXT);
    expect(link).toContain(LINK_HREF);
    expect(link).toContain(PRODUCTIONS_LINK_TEXT);
    expect(link.toLowerCase()).toContain("animation");
    expect(link.toLowerCase()).not.toContain("author animation");
    expect(link).not.toMatch(/[—–]/);
    expect(link).not.toContain("$");
  });
});
