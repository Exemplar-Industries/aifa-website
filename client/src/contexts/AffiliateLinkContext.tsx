/**
 * AffiliateLinkContext — Global affiliate link state + Meta Pixel tracking
 *
 * AFFILIATE FLOW:
 * 1. Creator's ad → aifilmacademy.com?ref=<their_ref_code>
 * 2. After hydration, this context reads ?ref= from the URL
 * 3. useSkoolUrl() returns Skool URL with ref appended → creator gets credit
 * 4. trackCtaClick() fires a Meta Pixel Lead event with ref data
 *    so Meta knows which creator's ad drove the join click. The community is free, so no price is sent.
 *
 * The first render stays on the bare Skool URL so it matches prerendered HTML,
 * which is produced with no browser and therefore no ref. Reading the ref during
 * that render would hydrate a different href than the server wrote, and React
 * leaves the server href in the DOM.
 *
 * CONTRACTOR REF CODES (from TEAM_Full_Contractor_Database):
 * cf768b4a74b447ed9248d18863689820 → Bruno Saki
 * d4171d9df4bf4059ad11d646844b9754 → Shahine
 * 8d29de4f3923438e880029c66552ca4c → Mark Kobayashi
 * 776e24598283460494f9d93de34297a6 → TeeCee
 * f5511ea8e89d4136b8b9514927c5c4c0 → Gentrit Brahimi
 */

import { createContext, useContext, useCallback, useLayoutEffect, useState, ReactNode } from "react";

const BASE_SKOOL_URL = "https://www.skool.com/aifilmacademy/about";
const SESSION_KEY = "aifa_ref";

// Declare fbq for TypeScript (Meta Pixel global)
declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _aifaRef?: string | null;
  }
}

/**
 * Resolve the ref code from the current page.
 * Priority: URL param → sessionStorage → window._aifaRef (set by pixel script)
 */
function resolveAffiliateRef(): string | null {
  try {
    const urlRef = new URLSearchParams(window.location.search).get("ref");
    if (urlRef) {
      sessionStorage.setItem(SESSION_KEY, urlRef);
      return urlRef;
    }
    const sessionRef = sessionStorage.getItem(SESSION_KEY);
    if (sessionRef) return sessionRef;
    if (window._aifaRef) return window._aifaRef;
  } catch {
    // Restricted storage — fail silently
  }
  return null;
}

function skoolUrlFor(refCode: string | null): string {
  return refCode ? `${BASE_SKOOL_URL}?ref=${refCode}` : BASE_SKOOL_URL;
}

interface AffiliateLinkContextType {
  refCode: string | null;
  skoolUrl: string;
  trackCtaClick: (ctaLabel?: string) => void;
}

const AffiliateLinkContext = createContext<AffiliateLinkContextType>({
  refCode: null,
  skoolUrl: BASE_SKOOL_URL,
  trackCtaClick: () => {},
});

export function AffiliateLinkProvider({ children }: { children: ReactNode }) {
  const [refCode, setRefCode] = useState<string | null>(null);

  useLayoutEffect(() => {
    setRefCode(resolveAffiliateRef());
  }, []);

  /**
   * Call this when user clicks any "Join" CTA button.
   * Fires a Meta Pixel Lead event with affiliate data.
   * Meta uses this to attribute the join click to the correct ad/creator.
   * No price is sent because the community is free.
   */
  const trackCtaClick = useCallback((ctaLabel = "Join the Academy") => {
    if (typeof window.fbq === "function") {
      window.fbq("track", "Lead", {
        content_name: ctaLabel,
        content_category: refCode ? "affiliate_cta" : "organic_cta",
        // Attach ref code so you can filter by creator in Meta Events Manager
        ...(refCode && { content_ids: [refCode] }),
      });
    }
  }, [refCode]);

  return (
    <AffiliateLinkContext.Provider
      value={{
        refCode,
        skoolUrl: skoolUrlFor(refCode),
        trackCtaClick,
      }}
    >
      {children}
    </AffiliateLinkContext.Provider>
  );
}

/** Returns the correct Skool URL with affiliate ref appended if present */
export function useSkoolUrl(): string {
  return useContext(AffiliateLinkContext).skoolUrl;
}

/** Returns the raw ref code (e.g. "cf768b4a74b447ed9248d18863689820") or null */
export function useRefCode(): string | null {
  return useContext(AffiliateLinkContext).refCode;
}

/**
 * Returns both the URL and a click tracker.
 * Use this on CTA buttons to fire the Meta Pixel event on click.
 *
 * Usage:
 *   const { skoolUrl, trackCtaClick } = useSkoolCta();
 *   <a href={skoolUrl} onClick={() => trackCtaClick("Hero CTA")}>Join Now</a>
 */
export function useSkoolCta() {
  const { skoolUrl, trackCtaClick } = useContext(AffiliateLinkContext);
  return { skoolUrl, trackCtaClick };
}
