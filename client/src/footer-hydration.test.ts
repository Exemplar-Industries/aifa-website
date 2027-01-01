// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPublicPage } from "./entry-server";

/**
 * Seam: footer copyright text in prerendered HTML, then the same tree after hydrateRoot.
 * Catches a runtime clock year that disagrees with HTML written at build/prerender time
 * (React recoverable hydration error #418).
 * Misses browser-only console noise from third-party tags and pages that skip the global Footer.
 */

const NEXT_YEAR_CLOCK = new Date("2028-01-01T12:00:00.000Z");
const FOOTER_YEAR = /© (\d{4}) AI Film Academy\. All rights reserved\./;

function visibleMarkup(markup: string): string {
  return markup.replace(/<!--.*?-->/g, "");
}

function mockMatchMedia(): void {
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
}

function footerYearFrom(markup: string): string {
  const match = visibleMarkup(markup).match(FOOTER_YEAR);
  if (!match?.[1]) throw new Error("markup is missing the footer copyright year");
  return match[1];
}

async function hydrate(markup: string, path: string): Promise<{ recoverable: unknown[]; consoleErrors: string[] }> {
  document.body.innerHTML = `<div id="root">${markup}</div>`;
  window.history.replaceState({}, "", path);
  const recoverable: unknown[] = [];
  const consoleErrors: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args.map(String).join(" "));
    originalError.apply(console, args);
  };
  try {
    const { hydrateRoot } = await import("react-dom/client");
    const { default: App } = await import("./App");
    const root = document.getElementById("root");
    if (!root) throw new Error("missing root");
    hydrateRoot(root, createElement(App), {
      onRecoverableError(error) {
        recoverable.push(error);
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { recoverable, consoleErrors };
  } finally {
    console.error = originalError;
  }
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  sessionStorage.clear();
});

describe("footer year hydration", () => {
  it.each(["/", "/productions", "/work-with-brandon", "/faq"] as const)(
    "keeps the prerendered copyright year on %s after the clock moves to the next year",
    async (path) => {
      mockMatchMedia();

      const markup = await renderPublicPage(path);
      const prerenderedYear = footerYearFrom(markup);

      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(NEXT_YEAR_CLOCK);
      expect(new Date().getFullYear()).toBe(2028);

      const { recoverable, consoleErrors } = await hydrate(markup, path);
      const hydratedYear = footerYearFrom(document.body.innerHTML);

      expect(recoverable).toEqual([]);
      expect(consoleErrors.filter((line) => /hydrat|418|did not match/i.test(line))).toEqual([]);
      expect(hydratedYear).toBe(prerenderedYear);
    },
  );
});
