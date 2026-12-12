import { describe, expect, it } from "vitest";
import { digestRunKey, isDigestSendWindow, retryIsDue } from "./inquiry-schedule";

describe("daily digest schedule", () => {
  it("opens the window at 8:00 PM Pacific and closes it at 8:30, in both PST and PDT", () => {
    const cases: Array<[string, boolean, string]> = [
      ["2026-12-07T03:59:00.000Z", false, "2026-12-06"],
      ["2026-12-07T04:00:00.000Z", true, "2026-12-06"],
      ["2026-12-07T04:29:00.000Z", true, "2026-12-06"],
      ["2026-12-07T04:30:00.000Z", false, "2026-12-06"],
      ["2026-03-09T02:59:00.000Z", false, "2026-03-08"],
      ["2026-03-09T03:00:00.000Z", true, "2026-03-08"],
      ["2026-03-09T03:29:00.000Z", true, "2026-03-08"],
      ["2026-11-02T03:59:00.000Z", false, "2026-11-01"],
      ["2026-11-02T04:00:00.000Z", true, "2026-11-01"],
      ["2026-07-07T02:59:00.000Z", false, "2026-07-06"],
      ["2026-07-07T03:00:00.000Z", true, "2026-07-06"],
    ];
    for (const [iso, open, runKey] of cases) {
      const now = new Date(iso);
      expect(isDigestSendWindow(now), iso).toBe(open);
      expect(digestRunKey(now), iso).toBe(runKey);
    }
  });

  it("waits five minutes between inquiry mail retries", () => {
    const start = Date.parse("2026-12-07T04:00:00.000Z");
    expect(retryIsDue(start + 4 * 60 * 1000, start)).toBe(false);
    expect(retryIsDue(start + 5 * 60 * 1000, start)).toBe(true);
  });
});
