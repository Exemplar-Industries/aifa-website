import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { handleFreeTraining, resetFreeTrainingRateLimits } from "./free-training";
import type { MailerLiteClient, MailerLiteUpsertResult } from "./mailerlite";

const TOKEN = "mltok_test_do_not_log";

function validBody() {
  return {
    firstName: "Ada",
    email: "ada@example.com",
    source: "free_video_training",
    group: "Free Video Training",
    marketingConsent: true,
    turnstileToken: "token-ada",
    companyWebsite: "",
    submittedAt: "2026-11-26T17:00:00.000Z",
    elapsedMs: 4000,
  };
}

async function listen(app: express.Express): Promise<{ base: string; close: () => Promise<void> }> {
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

describe("free training delivery modes", () => {
  const originalFetch = globalThis.fetch;
  const outbound = vi.fn();
  let running: { base: string; close: () => Promise<void> } | undefined;

  afterEach(async () => {
    if (running) await running.close();
    running = undefined;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    resetFreeTrainingRateLimits();
  });

  async function post(env: NodeJS.ProcessEnv, mailerlite?: MailerLiteClient, webhookStatus = 200, webhookBody = "{}") {
    resetFreeTrainingRateLimits();
    vi.restoreAllMocks();
    outbound.mockReset();
    outbound.mockResolvedValue(new Response(webhookBody, { status: webhookStatus }));
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("127.0.0.1") || url.includes("localhost")) return originalFetch(input, init);
      return outbound(url, init);
    }) as typeof fetch;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = express();
    app.use(express.json());
    app.post("/api/free-training", (req, res) => {
      void handleFreeTraining(req, res, { env, mailerlite });
    });
    running = await listen(app);
    const response = await originalFetch(`${running.base}/api/free-training`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody()),
    });
    const json = (await response.json()) as { success: boolean; error?: string };
    return { status: response.status, json, error };
  }

  function client(result: MailerLiteUpsertResult, seen: unknown[]): MailerLiteClient {
    return {
      async upsertFreeTrainingSubscriber(input) {
        seen.push(input);
        return result;
      },
    };
  }

  it("stays on n8n until the mode flag changes", async () => {
    const seen: unknown[] = [];
    const result = await post(
      { AIFA_FREE_TRAINING_WEBHOOK_URL: "https://webhook.test/free-training", MAILERLITE_API_TOKEN: TOKEN },
      client({ ok: true, subscriberId: "sub_1", created: true }, seen),
    );
    expect(result.status).toBe(200);
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(String(outbound.mock.calls[0]?.[0])).toBe("https://webhook.test/free-training");
    expect(seen).toEqual([]);
  });

  it("lets n8n decide the response in both mode and does not fail the visitor when MailerLite fails", async () => {
    const seen: unknown[] = [];
    const result = await post(
      {
        AIFA_FREE_TRAINING_WEBHOOK_URL: "https://webhook.test/free-training",
        AIFA_FREE_TRAINING_DELIVERY_MODE: "dual",
        MAILERLITE_API_TOKEN: TOKEN,
      },
      client({ ok: false, status: 422 }, seen),
    );
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ success: true });
    expect(seen).toEqual([{ email: "ada@example.com", firstName: "Ada" }]);
    expect(result.error.mock.calls.flat().join(" ")).toContain("status 422");
    expect(result.error.mock.calls.flat().join(" ")).not.toContain(TOKEN);
    expect(JSON.stringify(result.json)).not.toContain(TOKEN);
  });

  it("returns the n8n error in both mode without calling MailerLite when n8n fails", async () => {
    const seen: unknown[] = [];
    const result = await post(
      {
        AIFA_FREE_TRAINING_WEBHOOK_URL: "https://webhook.test/free-training",
        AIFA_FREE_TRAINING_DELIVERY_MODE: "both",
      },
      client({ ok: true, subscriberId: "sub_1", created: true }, seen),
      500,
    );
    expect(result.status).toBe(502);
    expect(seen).toEqual([]);
  });

  it("upserts directly and does not call n8n", async () => {
    const seen: unknown[] = [];
    const result = await post(
      { AIFA_FREE_TRAINING_DELIVERY_MODE: "direct", MAILERLITE_API_TOKEN: TOKEN },
      client({ ok: true, subscriberId: "sub_1", created: false }, seen),
    );
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ success: true });
    expect(outbound).not.toHaveBeenCalled();
    expect(seen).toEqual([{ email: "ada@example.com", firstName: "Ada" }]);
  });

  it("returns 502 when a direct MailerLite upsert fails and 503 when it is not configured", async () => {
    const failed = await post(
      { AIFA_FREE_TRAINING_DELIVERY_MODE: "direct" },
      client({ ok: false, status: 500 }, []),
    );
    expect(failed.status).toBe(502);
    expect(failed.json.success).toBe(false);
    await running?.close();
    running = undefined;

    const missing = await post({ AIFA_FREE_TRAINING_DELIVERY_MODE: "direct" });
    expect(missing.status).toBe(503);
    expect(missing.error.mock.calls.flat().join(" ")).toContain("MAILERLITE_API_TOKEN is not set");
    expect(missing.error.mock.calls.flat().join(" ")).not.toContain(TOKEN);
  });

  it("returns 502 when n8n rejects the signup with 400 and does not mention Turnstile", async () => {
    const result = await post(
      { AIFA_FREE_TRAINING_WEBHOOK_URL: "https://webhook.test/free-training" },
      undefined,
      400,
      JSON.stringify({ error: "Turnstile verification failed", turnstileToken: "token-ada" }),
    );
    expect(result.status).toBe(502);
    expect(result.json).toEqual({
      success: false,
      error: "We could not send your request right now. Please try again shortly.",
    });
    expect(JSON.stringify(result.json)).not.toMatch(/turnstile|verification/i);
    const logged = result.error.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
    expect(logged).toContain("[free-training] n8n rejected the signup with status 400");
    expect(logged).not.toContain("token-ada");
    expect(logged).not.toMatch(/turnstile/i);
  });
});
