import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { handleInquiry, resetInquiryRateLimits } from "./inquiry";
import { runInquiryRetryTick } from "./inquiry-jobs";
import { createMemoryInquiryStore, type MemoryInquiryStore } from "./inquiry-store";
import { createInquiryMailerWithSenders, type DeliveryMessage, type InquiryMailer } from "./mailer";

const LEAD = "lead@example.com";
const SHADOW = "shadow-inbox@example.com";

function validBody(email = LEAD) {
  return {
    formType: "Author animation or consulting inquiry",
    fields: {
      name: "Ada Lovelace",
      email,
      message: "We need a short book trailer.",
    },
    turnstileToken: "",
    honeypot: "",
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

function recordingMailer(sent: DeliveryMessage[]): InquiryMailer {
  return createInquiryMailerWithSenders({
    alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
    digestFrom: "Brandon P <llcexemplar@gmail.com>",
    alert: { async send(message) { sent.push(message); } },
    llc: { async send(message) { sent.push(message); } },
  });
}

describe("inquiry delivery modes", () => {
  const originalFetch = globalThis.fetch;
  const outbound = vi.fn();
  let running: { base: string; close: () => Promise<void> } | undefined;
  let store: MemoryInquiryStore;
  let sent: DeliveryMessage[];

  beforeEach(async () => {
    resetInquiryRateLimits();
    store = createMemoryInquiryStore();
    sent = [];
    outbound.mockReset();
    outbound.mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("127.0.0.1") || url.includes("localhost")) return originalFetch(input, init);
      return outbound(url, init);
    }) as typeof fetch;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(async () => {
    if (running) await running.close();
    running = undefined;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    resetInquiryRateLimits();
  });

  async function post(env: NodeJS.ProcessEnv, body: unknown = validBody()) {
    const app = express();
    app.use(express.json());
    const mailer = recordingMailer(sent);
    app.post("/api/inquiry", (req, res) => {
      void handleInquiry(req, res, { env, store, mailer });
    });
    running = await listen(app);
    const response = await originalFetch(`${running.base}/api/inquiry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, json: (await response.json()) as { success: boolean } };
  }

  it("keeps the default n8n path and does not store or send mail", async () => {
    store.insert = async () => {
      throw new Error("n8n mode must not store");
    };
    const result = await post({
      AIFA_INQUIRY_WEBHOOK_URL: "https://webhook.test/inquiry",
      AIFA_INQUIRY_DELIVERY_MODE: "live",
    });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ success: true });
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([]);
    expect(store.rows()).toEqual([]);
  });

  it("sends a shadow alert only to the internal inbox and still lets n8n answer the visitor", async () => {
    const result = await post({
      AIFA_INQUIRY_WEBHOOK_URL: "https://webhook.test/inquiry",
      AIFA_INQUIRY_DELIVERY_MODE: "shadow",
      AIFA_SHADOW_TO: SHADOW,
      AIFA_INQUIRY_ALERT_TO: LEAD,
    });
    expect(result.status).toBe(200);
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(sent.map((message) => message.to)).toEqual([SHADOW]);
    expect(sent[0]?.from).toBe("AI Film Academy <brandon@aifilmacademy.com>");
    expect(sent[0]?.subject.startsWith("[SHADOW] AIFA Author animation or consulting inquiry:")).toBe(true);
    expect(sent[0]?.replyTo).toBeUndefined();
    expect(sent.every((message) => message.to.toLowerCase() !== LEAD)).toBe(true);
    expect(store.rows()[0]?.shadow).toBe(true);

    await runInquiryRetryTick(new Date(), {
      env: { AIFA_INQUIRY_DELIVERY_MODE: "shadow", AIFA_SHADOW_TO: SHADOW },
      store,
      mailer: recordingMailer(sent),
    });
    expect(sent.filter((message) => message.to.toLowerCase() === LEAD)).toEqual([]);
  });

  it("does not email the lead when the shadow inbox is missing or is the lead", async () => {
    const missing = await post({
      AIFA_INQUIRY_WEBHOOK_URL: "https://webhook.test/inquiry",
      AIFA_INQUIRY_DELIVERY_MODE: "shadow",
    });
    expect(missing.status).toBe(200);
    expect(sent).toEqual([]);
    await running.close();

    sent = [];
    store = createMemoryInquiryStore();
    const blocked = await post(
      {
        AIFA_INQUIRY_WEBHOOK_URL: "https://webhook.test/inquiry",
        AIFA_INQUIRY_DELIVERY_MODE: "shadow",
        AIFA_SHADOW_TO: LEAD,
      },
      validBody(LEAD),
    );
    expect(blocked.status).toBe(200);
    expect(sent).toEqual([]);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await runInquiryRetryTick(new Date(), {
        env: { AIFA_INQUIRY_DELIVERY_MODE: "shadow", AIFA_SHADOW_TO: LEAD },
        store,
        mailer: recordingMailer(sent),
      });
    }
    expect(sent).toEqual([]);
  });

  it("stores a direct inquiry, skips n8n, and still returns success when mail fails", async () => {
    const mailer: InquiryMailer = {
      async sendAlert() {
        throw Object.assign(new Error("smtp down"), { code: "ECONNECTION" });
      },
      async sendDigest() {
        throw new Error("unused");
      },
    };
    const app = express();
    app.use(express.json());
    app.post("/api/inquiry", (req, res) => {
      void handleInquiry(req, res, {
        env: { AIFA_INQUIRY_DELIVERY_MODE: "direct" },
        store,
        mailer,
      });
    });
    running = await listen(app);
    const response = await originalFetch(`${running.base}/api/inquiry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody()),
    });
    expect(response.status).toBe(200);
    expect(outbound).not.toHaveBeenCalled();
    const row = store.rows()[0];
    expect(row?.shadow).toBe(false);
    expect(row?.alertSentAt).toBeNull();
    expect(row?.alertAttempts).toBe(1);
    expect(row?.autoreplyAttempts).toBe(1);
  });

  it("sends the direct alert and auto-reply, then does not send them again", async () => {
    const result = await post({
      AIFA_INQUIRY_DELIVERY_MODE: "direct",
      AIFA_INQUIRY_ALERT_TO: "brandon@aifilmacademy.com",
      AIFA_MAIL_ALERT_USER: "brandon@aifilmacademy.com",
    });
    expect(result.status).toBe(200);
    expect(outbound).not.toHaveBeenCalled();
    const alert = sent.find((message) => message.to === "brandon@aifilmacademy.com");
    const reply = sent.find((message) => message.to === LEAD);
    expect(alert?.subject).toBe("AIFA Author animation or consulting inquiry: lead@example.com");
    expect(alert?.from).toBe("AI Film Academy <brandon@aifilmacademy.com>");
    expect(alert?.replyTo).toBeUndefined();
    expect(reply?.subject).toBe("AI Film Academy: Your Inquiry Is In \u2014 What Happens Next");
    expect(reply?.replyTo).toBe("brandon@aifilmacademy.com");
    expect(reply?.html).toContain("Hi Ada,");

    const before = sent.length;
    await runInquiryRetryTick(new Date(), {
      env: { AIFA_INQUIRY_DELIVERY_MODE: "direct" },
      store,
      mailer: recordingMailer(sent),
    });
    expect(sent).toHaveLength(before);
    expect(store.rows()[0]?.alertSentAt).toBeTruthy();
    expect(store.rows()[0]?.autoreplySentAt).toBeTruthy();
  });

  it("sends the production auto-reply when the stored form type is a production inquiry", async () => {
    await store.insert({
      formType: "Production inquiry",
      fields: { name: "Ada Lovelace", email: LEAD, message: "A feature." },
      shadow: false,
      createdAt: "2026-12-06T16:00:00.000Z",
    });
    await runInquiryRetryTick(new Date(), {
      env: { AIFA_INQUIRY_DELIVERY_MODE: "direct" },
      store,
      mailer: recordingMailer(sent),
    });
    const reply = sent.find((message) => message.to === LEAD);
    expect(reply?.subject).toBe("AI Film Academy: Your Production Inquiry Is In \u2014 What Happens Next");
    expect(reply?.html).toContain("Thanks for reaching out to AI Film Academy Productions. We received your brief and will get back to you within 24 hours.");
    expect(reply?.html).toContain("If you have a one-pager, pitch deck, or useful references, you can reply directly to this email.");
  });

  it("stops retrying a direct inquiry after five failed attempts", async () => {
    const failing = createMemoryInquiryStore();
    await failing.insert({
      formType: "Events inquiry",
      fields: { name: "Ada Lovelace", email: LEAD, message: "Hello there." },
      shadow: false,
      createdAt: "2026-12-06T16:00:00.000Z",
    });
    let calls = 0;
    const mailer: InquiryMailer = {
      async sendAlert() {
        calls += 1;
        throw new Error("smtp down");
      },
      async sendDigest() {},
    };
    const env = { AIFA_INQUIRY_DELIVERY_MODE: "direct" };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await runInquiryRetryTick(new Date(), { env, store: failing, mailer });
    }
    expect(calls).toBe(10);
    await runInquiryRetryTick(new Date(), { env, store: failing, mailer });
    expect(calls).toBe(10);
    expect(failing.rows()[0]).toMatchObject({ alertAttempts: 5, autoreplyAttempts: 5, alertSentAt: null, autoreplySentAt: null });
  });

  it("returns 502 for a direct inquiry when the row cannot be stored", async () => {
    store.insert = async () => {
      throw new Error("db down");
    };
    const result = await post({ AIFA_INQUIRY_DELIVERY_MODE: "direct" });
    expect(result.status).toBe(502);
    expect(result.json.success).toBe(false);
    expect(sent).toEqual([]);
    expect(outbound).not.toHaveBeenCalled();
  });
});
