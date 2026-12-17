import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { ANIMATED_TRAILER_PITCH_DECK_PATH } from "@shared/animated-trailer-pitch-deck";
import { normalizePublicPath } from "@shared/public-routes";

type AnyPage = ComponentType<any>;
type PageModule = { default: AnyPage };

export type LazyPage = {
  Component: LazyExoticComponent<PageModule["default"]>;
  preload: () => Promise<PageModule>;
};

/**
 * React.lazy only skips Suspense when the loader's then() runs synchronously.
 * preload() records the module; the next render then resolves in the same pass
 * so the prerendered HTML and the first client paint describe the same tree.
 */
export function lazyPage(factory: () => Promise<PageModule>): LazyPage {
  let loaded: PageModule | undefined;
  const remember = (module: PageModule) => {
    loaded = module;
    return module;
  };
  const load = () => {
    if (loaded) {
      const module = loaded;
      return {
        then(onFulfilled?: (value: PageModule) => unknown) {
          return onFulfilled?.(module);
        },
      } as Promise<PageModule>;
    }
    return factory().then(remember);
  };
  return { Component: lazy(load), preload: () => factory().then(remember) };
}

export const lazyRoutes = {
  "/faq": lazyPage(() => import("./pages/FAQ")),
  "/showcase": lazyPage(() => import("./pages/Showcase")),
  "/connect": lazyPage(() => import("./pages/Connect")),
  "/consulting": lazyPage(() => import("./pages/Consulting")),
  "/certification": lazyPage(() => import("./pages/Certification")),
  "/certification-status": lazyPage(() => import("./pages/CertificationStatus")),
  "/internal/lessons": lazyPage(() => import("./pages/InternalLessons")),
  "/lessons/:week": lazyPage(() => import("./pages/SlideViewer")),
  "/free-video-training": lazyPage(() => import("./pages/FreeVideoTraining")),
  "/resources": lazyPage(() => import("./pages/ResourceLibrary")),
  "/resources/workflows/how-to-make-an-ai-film": lazyPage(() => import("./pages/HowToMakeAIFilm")),
  "/resources/workflows/ai-character-consistency": lazyPage(() => import("./pages/CharacterConsistencyGuide")),
  "/resources/templates/ai-storyboard-template": lazyPage(() => import("./pages/AIStoryboardTemplate")),
  "/membership/success": lazyPage(() => import("./pages/MembershipSuccess")),
  "/refund-policy": lazyPage(() => import("./pages/RefundPolicy")),
  "/terms": lazyPage(() => import("./pages/Terms")),
  "/privacy": lazyPage(() => import("./pages/Privacy")),
  "/contact": lazyPage(() => import("./pages/Contact")),
  "/productions": lazyPage(() => import("./pages/Productions")),
  [ANIMATED_TRAILER_PITCH_DECK_PATH]: lazyPage(() => import("./pages/AnimatedTrailerPitchDeck")),
  "/work-with-brandon": lazyPage(() => import("./pages/WorkWithBrandon")),
  "/genjam/better-youth-0829": lazyPage(() => import("./pages/BetterYouthGenJam")),
  "/internal/slide-archive": lazyPage(() => import("./pages/SlideArchive")),
} satisfies Record<string, LazyPage>;

export function preloadRoute(pathname: string): Promise<unknown> {
  const path = normalizePublicPath(pathname);
  const exact = lazyRoutes[path as keyof typeof lazyRoutes];
  if (exact) return exact.preload();
  if (path.startsWith("/internal/slide-archive/")) return lazyRoutes["/internal/slide-archive"].preload();
  if (path.startsWith("/lessons/") && path.length > "/lessons/".length) return lazyRoutes["/lessons/:week"].preload();
  return Promise.resolve();
}
