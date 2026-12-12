const PACIFIC = "America/Los_Angeles";

export const INQUIRY_RETRY_INTERVAL_MS = 5 * 60 * 1000;
export const INQUIRY_MAIL_MAX_ATTEMPTS = 5;
export const DIGEST_WINDOW_MINUTES = 30;

export type PacificClock = {
  year: string;
  month: string;
  day: string;
  hour: number;
  minute: number;
};

export function pacificClock(now: Date): PacificClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  let hour = Number(pick("hour"));
  if (hour === 24) hour = 0;
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour,
    minute: Number(pick("minute")),
  };
}

/** LA calendar date at `now`. The digest claims this key once. */
export function digestRunKey(now: Date): string {
  const clock = pacificClock(now);
  return `${clock.year}-${clock.month}-${clock.day}`;
}

/** 8:00–8:29 PM America/Los_Angeles, including PDT and PST. */
export function isDigestSendWindow(now: Date): boolean {
  const clock = pacificClock(now);
  return clock.hour === 20 && clock.minute < DIGEST_WINDOW_MINUTES;
}

export function retryIsDue(nowMs: number, lastRetryMs: number): boolean {
  return nowMs - lastRetryMs >= INQUIRY_RETRY_INTERVAL_MS;
}
