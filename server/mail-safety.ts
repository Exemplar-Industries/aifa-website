const SINGLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function singleEmail(value: string | undefined | null): string | null {
  const clean = value?.replace(/[\r\n\u0000]/g, "").trim() ?? "";
  if (!SINGLE_EMAIL.test(clean)) return null;
  return clean;
}

export function sameMailbox(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Collapse header breaks so a field cannot add Bcc or a second To. */
export function headerSafe(value: string): string {
  return value.replace(/[\r\n\u0000]+/g, " ").replace(/[ \t]+/g, " ").trim();
}
