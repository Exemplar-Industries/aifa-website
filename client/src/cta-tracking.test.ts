// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Router } from "wouter";
import Seo from "./components/Seo";

/**
 * Seam: the document click listener in Seo, observed through window.gtag.
 * Catches missed CTA destinations, the wrong event name or label, a second
 * listener firing twice, and event params that carry a Calendly URL or query.
 * Misses GA4 network delivery and whether a real browser follows the link.
 */

type GtagCall = unknown[];

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let gtagCalls: GtagCall[] = [];

function ctaEvents(): GtagCall[] {
  return gtagCalls.filter((call) => call[0] === "event" && call[1] !== "page_view");
}

async function mountSeo(path: string): Promise<void> {
  window.history.replaceState({}, "", path);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(createElement(Router, null, createElement(Seo)));
  });
}

function addLink(href: string, text: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.setAttribute("href", href);
  link.textContent = text;
  link.addEventListener("click", (event) => event.preventDefault());
  document.body.appendChild(link);
  return link;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  gtagCalls = [];
  window.gtag = (...args: unknown[]) => {
    gtagCalls.push(args);
  };
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  host?.remove();
  host = null;
  document.body.innerHTML = "";
  delete window.gtag;
});

describe("CTA click tracking", () => {
  it("sends aifa_contact_cta_click with the link text when Work with Brandon is clicked", async () => {
    await mountSeo("/");
    const link = addLink("/work-with-brandon", "Work with Brandon");

    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_contact_cta_click", { cta_text: "Work with Brandon" }],
    ]);
  });

  it("sends aifa_contact_cta_click for the same-page production inquiry hash link", async () => {
    await mountSeo("/productions");
    const link = addLink("#production-inquiry", "Request a Custom Production");

    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_contact_cta_click", { cta_text: "Request a Custom Production" }],
    ]);
  });

  it("sends aifa_booking_cta_click for a Calendly booking link without the external URL", async () => {
    await mountSeo("/work-with-brandon");
    const link = addLink(
      "https://calendly.com/llcexemplar/strategy-call-w-brandon?month=2026-01",
      "book a call",
    );

    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_booking_cta_click", { cta_text: "book a call" }],
    ]);
    expect(JSON.stringify(ctaEvents())).not.toContain("calendly.com");
    expect(JSON.stringify(ctaEvents())).not.toContain("month=2026-01");
  });

  it("labels Work with Brandon clicks from Navbar, Footer, Productions, Connect, and the trailer page", async () => {
    await mountSeo("/");
    const labels = [
      "Work with Brandon",
      "Work Directly with Brandon",
      "New project inquiries start on Work with Brandon.",
    ];

    for (const text of labels) {
      gtagCalls = [];
      const link = addLink("/work-with-brandon", text);
      link.click();
      expect(ctaEvents()).toEqual([
        ["event", "aifa_contact_cta_click", { cta_text: text }],
      ]);
      link.remove();
    }
  });

  it("tracks a nested click inside the same-page production inquiry link", async () => {
    await mountSeo("/productions");
    const link = addLink("#production-inquiry", "");
    const icon = document.createElement("span");
    icon.textContent = "Request a Custom Production";
    link.appendChild(icon);

    icon.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_contact_cta_click", { cta_text: "Request a Custom Production" }],
    ]);
  });

  it("keeps a cross-page /productions#production-inquiry click on the existing production event", async () => {
    await mountSeo("/");
    const link = addLink("/productions#production-inquiry", "Request an animation project");

    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_production_cta_click", { cta_text: "Request an animation project" }],
    ]);
  });

  it("still sends the existing membership and free-training events", async () => {
    await mountSeo("/");
    const membership = addLink("https://www.skool.com/aifilmacademy/about", "Join AI Film Academy");
    membership.click();
    expect(ctaEvents()).toEqual([
      ["event", "aifa_membership_cta_click", { cta_text: "Join AI Film Academy" }],
    ]);

    gtagCalls = [];
    const training = addLink("/free-video-training", "Try Free");
    training.click();
    expect(ctaEvents()).toEqual([
      ["event", "aifa_free_training_click", { cta_text: "Try Free" }],
    ]);
  });

  it("still sends aifa_contact_cta_click for /contact", async () => {
    await mountSeo("/");
    const link = addLink("/contact", "Contact");

    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_contact_cta_click", { cta_text: "Contact" }],
    ]);
  });

  it("does not fire a second event when the same CTA is clicked again before the guard clears", async () => {
    await mountSeo("/");
    const link = addLink("/work-with-brandon", "Work with Brandon");

    link.click();
    link.click();

    expect(ctaEvents()).toEqual([
      ["event", "aifa_contact_cta_click", { cta_text: "Work with Brandon" }],
    ]);
  });

  it("does not fire when the clicked element already sent an event", async () => {
    await mountSeo("/work-with-brandon");
    const link = addLink("https://calendly.com/llcexemplar/strategy-call-w-brandon", "book a call");
    link.setAttribute("data-aifa-tracked", "true");

    link.click();

    expect(ctaEvents()).toEqual([]);
  });

  it("does not send a CTA event when gtag is absent", async () => {
    delete window.gtag;
    await mountSeo("/");
    const link = addLink("/work-with-brandon", "Work with Brandon");

    expect(() => link.click()).not.toThrow();
  });
});
