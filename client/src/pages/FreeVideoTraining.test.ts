import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import { settleFreeTrainingSubmit } from "./freeTrainingSubmit";

const SECURITY_CHECK = "Please complete the security check and try again.";
const SEND_FAILURE = "We couldn't send your request right now. Please try again in a minute.";
const VALIDATION = "Please enter your first name and a valid email.";

function response(status: number, body: unknown, ok = status >= 200 && status < 300) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

describe("Free Video Training form", () => {
  it("posts to the same-origin free-training route and does not embed an n8n webhook URL", () => {
    const source = fs.readFileSync(path.resolve("client/src/pages/FreeVideoTraining.tsx"), "utf8");
    expect(source).toContain('"/api/free-training"');
    expect(source).not.toMatch(/n8n\.cloud/);
    expect(source).not.toMatch(/https:\/\/.*webhook/);
    expect(source.match(/fetch\(FORM_WEBHOOK_URL/g)?.length).toBe(2);
  });

  it("wires both signup forms through the shared failure handler and resets each Turnstile widget", () => {
    const source = fs.readFileSync(path.resolve("client/src/pages/FreeVideoTraining.tsx"), "utf8");
    expect(source.match(/settleFreeTrainingSubmit\(/g)?.length).toBe(2);
    expect(source.match(/turnstileRef\.current\?\.reset\(\)/g)?.length).toBe(2);
    expect(source.match(/\{errorMessage\}/g)?.length).toBe(2);
  });
});

describe("free training signup errors", () => {
  it("shows the security check when the Turnstile token is missing and does not submit", async () => {
    const resetTurnstile = vi.fn();
    const post = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: null,
      post,
      resetTurnstile,
    });
    expect(result).toEqual({ ok: false, message: SECURITY_CHECK });
    expect(post).not.toHaveBeenCalled();
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("shows the server error on a 502 instead of the security check and resets Turnstile", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () =>
        response(502, {
          success: false,
          error: "We could not send your request right now. Please try again shortly.",
        }),
      resetTurnstile,
    });
    expect(result).toEqual({
      ok: false,
      message: "We could not send your request right now. Please try again shortly.",
    });
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("shows a retry message when a 5xx response has no error text", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () => response(503, { success: false }),
      resetTurnstile,
    });
    expect(result).toEqual({ ok: false, message: SEND_FAILURE });
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("shows a retry message when a 5xx body is not JSON", async () => {
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () => ({
        ok: false,
        status: 502,
        json: async () => {
          throw new Error("not json");
        },
      }),
      resetTurnstile: vi.fn(),
    });
    expect(result).toEqual({ ok: false, message: SEND_FAILURE });
  });

  it("shows the name and email message for a 400 validation error and resets Turnstile", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () =>
        response(400, {
          success: false,
          error: "Please enter your first name and a valid email.",
        }),
      resetTurnstile,
    });
    expect(result).toEqual({ ok: false, message: VALIDATION });
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("shows the security check when the server says verification failed", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () =>
        response(400, {
          success: false,
          error: "Bot verification failed. Please refresh and try again.",
        }),
      resetTurnstile,
    });
    expect(result).toEqual({ ok: false, message: SECURITY_CHECK });
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("keeps a non-validation 400 message from the server", async () => {
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () => response(400, { success: false, error: "Please wait a moment and submit again." }),
      resetTurnstile: vi.fn(),
    });
    expect(result).toEqual({ ok: false, message: "Please wait a moment and submit again." });
  });

  it("shows the retry message when the request fails before a response and resets Turnstile", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "used-once",
      post: async () => {
        throw new Error("network down");
      },
      resetTurnstile,
    });
    expect(result).toEqual({ ok: false, message: SEND_FAILURE });
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("does not reset Turnstile after a successful submit", async () => {
    const resetTurnstile = vi.fn();
    const result = await settleFreeTrainingSubmit({
      turnstileToken: "fresh",
      post: async () => response(200, { success: true }),
      resetTurnstile,
    });
    expect(result).toEqual({ ok: true });
    expect(resetTurnstile).not.toHaveBeenCalled();
  });
});
