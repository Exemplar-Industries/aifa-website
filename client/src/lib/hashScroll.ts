type HashTarget = { scrollIntoView: (options?: ScrollIntoViewOptions) => void };

/** Scrolls the element named by a URL hash into view. Returns false when there is nothing to scroll to. */
export function scrollToHashTarget(hash: string, getElementById: (id: string) => HashTarget | null): boolean {
  const id = hash.startsWith("#") ? hash.slice(1) : "";
  if (!id) return false;
  const element = getElementById(id);
  if (!element) return false;
  element.scrollIntoView({ block: "start" });
  return true;
}
