/**
 * Vite writes JS and CSS bundles to /assets with an 8-character content hash in the file name
 * (index-BLFwDB77.js). A new build gets a new name, so these files can be cached for a year.
 * Plain files such as /assets/afa-icon-180.png keep the default short cache.
 */
const HASHED_ASSET = /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|css|woff2?)$/;

export function isHashedAsset(filePath: string): boolean {
  return HASHED_ASSET.test(filePath.replace(/\\/g, "/"));
}

export function staticAssetHeaders(res: { setHeader(name: string, value: string): void }, filePath: string): void {
  if (isHashedAsset(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
}
