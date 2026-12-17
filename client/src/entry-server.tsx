import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { Router } from "wouter";
import { normalizePublicPath } from "@shared/public-routes";
import App from "./App";
import { preloadRoute } from "./routes";

/** Markup for #root. Callers put it in the document shell. Does not run browser JavaScript. */
export async function renderPublicPage(pathname: string): Promise<string> {
  const path = normalizePublicPath(pathname);
  await preloadRoute(path);
  return renderToString(createElement(Router, { ssrPath: path, children: createElement(App) }));
}
