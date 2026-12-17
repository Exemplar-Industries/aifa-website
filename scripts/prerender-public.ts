import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { PUBLIC_PRERENDER_PATHS } from "../shared/public-routes.ts";

const vite = await createServer({
  configFile: path.resolve("vite.config.ts"),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const mod = (await vite.ssrLoadModule("/src/entry-server.tsx")) as {
    renderPublicPage: (pathname: string) => Promise<string>;
  };
  const pages: Record<string, string> = {};
  for (const pathname of PUBLIC_PRERENDER_PATHS) {
    const html = await mod.renderPublicPage(pathname);
    if (!html.includes("<") || html.length < 200) {
      throw new Error(`Prerender of ${pathname} did not include page markup.`);
    }
    pages[pathname] = html;
    console.log(`[prerender] ${pathname} ${html.length} chars`);
  }
  const outDir = path.resolve("dist");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "prerender.json"), JSON.stringify(pages));
  console.log(`[prerender] wrote ${Object.keys(pages).length} pages`);
} finally {
  await vite.close();
}
