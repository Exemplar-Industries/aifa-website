import { describe, expect, it } from "vitest";
import { isHashedAsset, staticAssetHeaders } from "./static-cache";

describe("static asset caching", () => {
  it("recognises Vite hashed bundles", () => {
    expect(isHashedAsset("/app/dist/public/assets/index-BLFwDB77.js")).toBe(true);
    expect(isHashedAsset("/app/dist/public/assets/index-NKpNgid7.css")).toBe(true);
    expect(isHashedAsset("C:\\app\\dist\\public\\assets\\FAQ-BWGyGd81.js")).toBe(true);
    expect(isHashedAsset("/app/dist/public/assets/Productions-Cj-N0rdJ.js")).toBe(true);
  });

  it("leaves plain files and pages on the default cache", () => {
    expect(isHashedAsset("/app/dist/public/assets/afa-icon-180.png")).toBe(false);
    expect(isHashedAsset("/app/dist/public/index.html")).toBe(false);
    expect(isHashedAsset("/app/dist/public/sitemap.xml")).toBe(false);
    expect(isHashedAsset("/app/dist/public/slides/week1/index-abcdefgh.js")).toBe(false);
  });

  it("sets an immutable one-year cache only for hashed files", () => {
    const headers: Record<string, string> = {};
    const res = { setHeader: (name: string, value: string) => { headers[name] = value; } };
    staticAssetHeaders(res, "/x/assets/index-BLFwDB77.js");
    expect(headers["Cache-Control"]).toBe("public, max-age=31536000, immutable");
    const other: Record<string, string> = {};
    staticAssetHeaders({ setHeader: (name, value) => { other[name] = value; } }, "/x/index.html");
    expect(other).toEqual({});
  });
});
