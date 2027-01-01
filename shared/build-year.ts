/** Calendar year frozen into the client bundle and SSR so prerendered HTML matches hydration. */
export function buildYear(now = new Date()): number {
  return now.getFullYear();
}

/** Vite `define` map. Values must be JSON so the year is inlined as a numeric literal. */
export function viteBuildDefines(now = new Date()): Record<string, string> {
  return {
    __BUILD_YEAR__: JSON.stringify(buildYear(now)),
  };
}
