import { ANIMATED_TRAILER_PITCH_DECK_PATH } from "./animated-trailer-pitch-deck.ts";

/**
 * Public documents prerendered into the first HTML response.
 * Redirects, member lessons, and the live GenJam deck stay client-rendered.
 */
export const PUBLIC_PRERENDER_PATHS = [
  "/",
  "/free-video-training",
  "/work-with-brandon",
  "/certification",
  "/showcase",
  "/productions",
  "/resources",
  "/resources/workflows/how-to-make-an-ai-film",
  "/resources/workflows/ai-character-consistency",
  "/resources/templates/ai-storyboard-template",
  "/faq",
  "/contact",
  ANIMATED_TRAILER_PITCH_DECK_PATH,
  "/privacy",
  "/terms",
  "/refund-policy",
  "/connect",
  "/certification-status",
  "/membership/success",
  "/cref",
  "/genjam/character-sheet",
  "/genjam/better-youth-timer",
  "/404",
] as const;

export type PublicPrerenderPath = (typeof PUBLIC_PRERENDER_PATHS)[number];

export function normalizePublicPath(pathname: string): string {
  const pathOnly = pathname.split("?")[0]?.split("#")[0] ?? "/";
  if (pathOnly === "" || pathOnly === "/") return "/";
  return pathOnly.replace(/\/+$/, "") || "/";
}
