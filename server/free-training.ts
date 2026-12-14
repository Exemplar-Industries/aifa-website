import type { Request, Response } from "express";
import { freeTrainingDeliveryMode } from "./delivery-mode";
import { createMailerLiteClientFromEnv, type MailerLiteClient } from "./mailerlite";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_PATTERN = /https?:\/\/|www\./i;
const MAX_FIELD_LENGTH = 5000;
const IP_LIMIT = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_LIMIT = 2;
const EMAIL_WINDOW_MS = 10 * 60 * 1000;
const MIN_ELAPSED_MS = 2000;
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const N8N_TIMEOUT_MS = 15000;
const EXPECTED_SOURCE = "free_video_training";
const EXPECTED_GROUP = "Free Video Training";

const ipHits = new Map<string, number[]>();
const emailHits = new Map<string, number[]>();
let loggedMissingTurnstileSecret = false;
let lastPrunedAt = 0;

export function resetFreeTrainingRateLimits() {
  ipHits.clear();
  emailHits.clear();
  loggedMissingTurnstileSecret = false;
  lastPrunedAt = 0;
}

// Express resolves req.ip using the "trust proxy" setting (1 hop on Railway), so this
// is the address the platform proxy saw. Never read the leftmost X-Forwarded-For value
// here: a caller can put anything there to dodge the per-IP limit.
function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function prune(times: number[], windowMs: number, now: number): number[] {
  return times.filter((time) => now - time < windowMs);
}

function pruneAll(now: number) {
  if (now - lastPrunedAt < 60_000) return;
  lastPrunedAt = now;
  ipHits.forEach((times, key) => {
    const next = prune(times, IP_WINDOW_MS, now);
    if (next.length) ipHits.set(key, next);
    else ipHits.delete(key);
  });
  emailHits.forEach((times, key) => {
    const next = prune(times, EMAIL_WINDOW_MS, now);
    if (next.length) emailHits.set(key, next);
    else emailHits.delete(key);
  });
}

function isLimited(map: Map<string, number[]>, key: string, max: number, windowMs: number, now: number): boolean {
  const next = prune(map.get(key) ?? [], windowMs, now);
  if (next.length >= max) {
    map.set(key, next);
    return true;
  }
  next.push(now);
  map.set(key, next);
  return false;
}

function looksLikeGibberish(value: string): boolean {
  if (/(.)\1{10,}/.test(value)) return true;
  if (value.length > 0) {
    let controls = 0;
    for (const ch of value) {
      const code = ch.charCodeAt(0);
      if (code < 32 || (code >= 127 && code < 160)) controls += 1;
    }
    if (controls / value.length > 0.4) return true;
  }
  const tokens = value.trim().split(/\s+/);
  if (
    tokens.length === 1 &&
    tokens[0]!.length > 18 &&
    /^[a-z]+$/i.test(tokens[0]!) &&
    !/[aeiou]/i.test(tokens[0]!)
  ) {
    return true;
  }
  return false;
}

type FreeTrainingPayload = {
  firstName: string;
  email: string;
  source: string;
  group: string;
  marketingConsent: true;
  turnstileToken: string;
  companyWebsite: string;
  submittedAt: string;
  elapsedMs: number | undefined;
};

function parseFreeTraining(body: unknown): { ok: true; value: FreeTrainingPayload } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: "Invalid request." };
  }

  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (firstName.length < 1 || firstName.length > 120 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, error: "Please enter your first name and a valid email." };
  }
  if (email.length > MAX_FIELD_LENGTH) {
    return { ok: false, error: "Please enter your first name and a valid email." };
  }

  if (body.marketingConsent !== true) {
    return { ok: false, error: "Please agree to receive the free training." };
  }

  const source = typeof body.source === "string" ? body.source : EXPECTED_SOURCE;
  const group = typeof body.group === "string" ? body.group : EXPECTED_GROUP;
  if (source !== EXPECTED_SOURCE || group !== EXPECTED_GROUP) {
    return { ok: false, error: "Invalid request." };
  }

  const turnstileToken = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
  const companyWebsite = typeof body.companyWebsite === "string" ? body.companyWebsite : "";
  const elapsedMs = typeof body.elapsedMs === "number" && Number.isFinite(body.elapsedMs) ? body.elapsedMs : undefined;
  const submittedAt =
    typeof body.submittedAt === "string" && body.submittedAt.trim() && body.submittedAt.length <= 40
      ? body.submittedAt
      : new Date().toISOString();

  return {
    ok: true,
    value: {
      firstName,
      email,
      source: EXPECTED_SOURCE,
      group: EXPECTED_GROUP,
      marketingConsent: true,
      turnstileToken,
      companyWebsite,
      submittedAt,
      elapsedMs,
    },
  };
}

async function verifyTurnstile(token: string, ip: string, secret: string): Promise<boolean> {
  const payload = new URLSearchParams({
    secret,
    response: token,
    remoteip: ip,
  });
  const response = await fetch(TURNSTILE_VERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: payload,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return false;
  const data = (await response.json().catch(() => null)) as { success?: boolean } | null;
  return data?.success === true;
}

async function forwardToN8n(
  payload: FreeTrainingPayload,
  env: NodeJS.ProcessEnv,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const webhookUrl = env.AIFA_FREE_TRAINING_WEBHOOK_URL?.trim() || "";
  if (!webhookUrl) {
    console.error("[free-training] AIFA_FREE_TRAINING_WEBHOOK_URL is not set.");
    return { ok: false, status: 503, error: "We could not send your request right now. Please try again shortly." };
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The site already verified the Turnstile token. Forwarding it makes n8n
      // spend that single-use token and reject the signup.
      body: JSON.stringify({
        firstName: payload.firstName,
        email: payload.email,
        source: payload.source,
        group: payload.group,
        marketingConsent: payload.marketingConsent,
        companyWebsite: payload.companyWebsite,
        submittedAt: payload.submittedAt,
        elapsedMs: payload.elapsedMs,
      }),
      signal: AbortSignal.timeout(N8N_TIMEOUT_MS),
    });
    if (!response.ok) {
      if (response.status === 400) {
        console.error("[free-training] n8n rejected the signup with status 400");
      } else {
        console.error(`[free-training] Webhook forwarding failed with status ${response.status}`);
      }
      return { ok: false, status: 502, error: "We could not send your request right now. Please try again shortly." };
    }
    return { ok: true };
  } catch (error) {
    console.error("[free-training] Webhook forwarding failed:", error);
    return { ok: false, status: 502, error: "We could not send your request right now. Please try again shortly." };
  }
}

function resolveFreeTrainingRuntime(runtime: unknown): { env: NodeJS.ProcessEnv; mailerlite?: MailerLiteClient } {
  if (!runtime || typeof runtime !== "object") return { env: process.env };
  const record = runtime as { env?: unknown; mailerlite?: MailerLiteClient };
  const env = record.env && typeof record.env === "object" ? (record.env as NodeJS.ProcessEnv) : process.env;
  return { env, mailerlite: record.mailerlite };
}

export async function handleFreeTraining(req: Request, res: Response, runtime?: unknown) {
  const { env, mailerlite } = resolveFreeTrainingRuntime(runtime);
  const parsed = parseFreeTraining(req.body);
  if (!parsed.ok) {
    res.status(400).json({ success: false, error: parsed.error });
    return;
  }

  const payload = parsed.value;

  if (payload.companyWebsite.trim().length > 0) {
    res.status(200).json({ success: true });
    return;
  }

  if (typeof payload.elapsedMs === "number" && payload.elapsedMs < MIN_ELAPSED_MS) {
    res.status(400).json({ success: false, error: "Please wait a moment and submit again." });
    return;
  }

  const ip = clientIp(req);
  const secret = env.TURNSTILE_SECRET_KEY?.trim() || "";
  if (!secret && env.NODE_ENV === "production") {
    // Fail closed: a lost secret must not silently turn bot verification off.
    console.error("[free-training] TURNSTILE_SECRET_KEY is not set in production. Refusing submissions.");
    res.status(503).json({ success: false, error: "This form is temporarily unavailable. Please try again later." });
    return;
  }
  if (!secret) {
    if (!loggedMissingTurnstileSecret) {
      loggedMissingTurnstileSecret = true;
      console.warn("[free-training] TURNSTILE_SECRET_KEY is not set. Submissions will be accepted with honeypot and rate-limit checks only.");
    }
  } else {
    if (!payload.turnstileToken) {
      res.status(400).json({ success: false, error: "Bot verification failed. Please refresh and try again." });
      return;
    }
    try {
      const verified = await verifyTurnstile(payload.turnstileToken, ip, secret);
      if (!verified) {
        res.status(400).json({ success: false, error: "Bot verification failed. Please refresh and try again." });
        return;
      }
    } catch (error) {
      console.error("[free-training] Turnstile verification failed:", error);
      res.status(400).json({ success: false, error: "Bot verification failed. Please refresh and try again." });
      return;
    }
  }

  const now = Date.now();
  pruneAll(now);
  if (
    isLimited(ipHits, ip, IP_LIMIT, IP_WINDOW_MS, now) ||
    isLimited(emailHits, payload.email, EMAIL_LIMIT, EMAIL_WINDOW_MS, now)
  ) {
    res.status(429).json({ success: false, error: "Too many requests. Please try again later." });
    return;
  }

  if (URL_PATTERN.test(payload.firstName) || looksLikeGibberish(payload.firstName)) {
    res.status(400).json({ success: false, error: "Invalid request." });
    return;
  }

  const mode = freeTrainingDeliveryMode(env);
  if (mode !== "direct") {
    const forwarded = await forwardToN8n(payload, env);
    if (!forwarded.ok) {
      res.status(forwarded.status).json({ success: false, error: forwarded.error });
      return;
    }
  }

  if (mode !== "n8n") {
    const client = mailerlite ?? createMailerLiteClientFromEnv(env);
    if (!client) {
      console.error("[free-training] MAILERLITE_API_TOKEN is not set.");
      if (mode === "direct") {
        res.status(503).json({ success: false, error: "We could not send your request right now. Please try again shortly." });
        return;
      }
    } else {
      try {
        const upserted = await client.upsertFreeTrainingSubscriber({
          email: payload.email,
          firstName: payload.firstName,
        });
        if (!upserted.ok) {
          console.error(`[free-training] MailerLite upsert failed with status ${upserted.status}`);
          if (mode === "direct") {
            res.status(502).json({ success: false, error: "We could not send your request right now. Please try again shortly." });
            return;
          }
        }
      } catch (error) {
        const name = error instanceof Error ? error.name : "Error";
        console.error(`[free-training] MailerLite upsert failed (${name})`);
        if (mode === "direct") {
          res.status(502).json({ success: false, error: "We could not send your request right now. Please try again shortly." });
          return;
        }
      }
    }
  }

  res.status(200).json({ success: true });
}
