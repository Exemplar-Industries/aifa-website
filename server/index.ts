import express from "express";
import { handleInquiry } from "./inquiry";
import { handleFreeTraining } from "./free-training";
import { startInquiryMaintenance } from "./inquiry-jobs";
import { DEFAULT_ALERT_TO, paidPurchaseDeliveryMode } from "./delivery-mode";
import { createInquiryMailer } from "./mailer";
import { createMailerLiteClientFromEnv } from "./mailerlite";
import { deliverPaidPurchase, paidPurchasePayloadFromCheckout } from "./paid-purchase";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import axios from "axios";
import crypto from "crypto";
import fs from "fs";
import { staticAssetHeaders } from "./static-cache";
import { securityHeaders } from "./security-headers";
import { withCrawlFallback } from "./seo-fallback";
import { injectPrerenderedRoot, readPrerenderedPages } from "./prerender-document";
import { normalizePublicPath } from "../shared/public-routes.ts";
import {
  ANIMATED_TRAILER_PITCH_DECK_DESCRIPTION,
  ANIMATED_TRAILER_PITCH_DECK_JSON_LD,
  ANIMATED_TRAILER_PITCH_DECK_PATH,
  ANIMATED_TRAILER_PITCH_DECK_TITLE,
} from "../shared/animated-trailer-pitch-deck.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── STRIPE CONFIG ───────────────────────────────────────────────────────────
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;
// Retain only during a controlled signing-secret overlap. Remove after Stripe's
// previous-secret grace period and after webhook delivery has been verified.
const STRIPE_WEBHOOK_SECRET_PREVIOUS = process.env.STRIPE_WEBHOOK_SECRET_PREVIOUS || "";
const SKOOL_MEMBERSHIP_URL = "https://www.skool.com/aifilmacademy/about";

// ─── PAID-SUBSCRIBER INVITE CLAIM CONFIG ──────────────────────────────────────
// Leftover Stripe events may still record an invite_claims row. These values are
// provided through Railway, never source fallbacks.
const AIFA_SUPABASE_URL = process.env.AIFA_SUPABASE_URL || "";
const AIFA_SUPABASE_ANON_KEY = process.env.AIFA_SUPABASE_ANON_KEY || "";
const AIFA_SUPABASE_SERVICE_ROLE_KEY = process.env.AIFA_SUPABASE_SERVICE_ROLE_KEY || "";
const AIFA_ARCHIVE_PASSCODE = process.env.AIFA_ARCHIVE_PASSCODE || "";
// Dedicated signing secret for archive sessions. It must not fall back to the Stripe
// webhook secret or the passcode: a stolen cookie would then allow offline guessing of
// either one. If it is unset, archive sign-in is disabled (fail closed).
const AIFA_ARCHIVE_SESSION_SECRET = process.env.AIFA_ARCHIVE_SESSION_SECRET || "";
const AIFA_ARCHIVE_COOKIE = "aifa_archive_access";
const AIFA_ARCHIVE_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;
const AIFA_ARCHIVE_MEDIA = new Map([
  ["push_in_guitar_tuning.mp4", "private/camera-motion/push_in_guitar_tuning.mp4"],
  ["pull_out_guitar_fireplace.mp4", "private/camera-motion/pull_out_guitar_fireplace.mp4"],
  ["tracking_car_driving_away.mp4", "private/camera-motion/tracking_car_driving_away.mp4"],
  ["pan_neon_market.mp4", "private/camera-motion/pan_neon_market.mp4"],
  ["orbit_option_b_first4.mp4", "private/camera-motion/orbit_option_b_first4.mp4"],
  ["crane_neon_market_trimmed.mp4", "private/camera-motion/crane_neon_market_trimmed.mp4"],
  ["storyboard-football.png", "private/camera-angles/storyboard-football.png"],
  ["storyboard-forest.png", "private/camera-angles/storyboard-forest.png"],
  ["storyboard-creator.png", "private/camera-angles/storyboard-creator.png"],
  ["character-sheet-santiago.jpg", "private/character-consistency/character-sheet-santiago.jpg"],
]);

function parseCookies(header: string | undefined): Record<string, string> {
  return (header ?? "").split(";").reduce<Record<string, string>>((cookies, pair) => {
    const separator = pair.indexOf("=");
    if (separator > 0) {
      const key = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      cookies[key] = decodeURIComponent(value);
    }
    return cookies;
  }, {});
}

function archiveSessionSignature(expiresAt: number): string {
  return crypto.createHmac("sha256", AIFA_ARCHIVE_SESSION_SECRET).update(`archive:${expiresAt}`).digest("hex");
}

// ── Archive passcode attempt limits ─────────────────────────────────────────
// In-memory, per client IP (req.ip honors trust proxy). 8 wrong guesses lock that IP out
// for 15 minutes. Correct passcodes never count against the limit.
const ARCHIVE_UNLOCK_MAX_FAILURES = 8;
const ARCHIVE_UNLOCK_WINDOW_MS = 15 * 60 * 1000;
const archiveUnlockFailures = new Map<string, { count: number; resetAt: number }>();

function archiveUnlockLockSeconds(key: string, now = Date.now()): number {
  archiveUnlockFailures.forEach((v, k) => {
    if (v.resetAt <= now) archiveUnlockFailures.delete(k);
  });
  const entry = archiveUnlockFailures.get(key);
  if (!entry || entry.count < ARCHIVE_UNLOCK_MAX_FAILURES) return 0;
  return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
}

function recordArchiveUnlockFailure(key: string, now = Date.now()) {
  const entry = archiveUnlockFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    archiveUnlockFailures.set(key, { count: 1, resetAt: now + ARCHIVE_UNLOCK_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearArchiveUnlockFailures(key: string) {
  archiveUnlockFailures.delete(key);
}

function createArchiveSession(): string {
  const expiresAt = Date.now() + AIFA_ARCHIVE_SESSION_MAX_AGE_SECONDS * 1000;
  return `${expiresAt}.${archiveSessionSignature(expiresAt)}`;
}

function hasArchiveAccess(cookieHeader: string | undefined): boolean {
  if (!AIFA_ARCHIVE_SESSION_SECRET) return false;
  const token = parseCookies(cookieHeader)[AIFA_ARCHIVE_COOKIE];
  if (!token) return false;
  const [expiresValue, signature] = token.split(".");
  const expiresAt = Number(expiresValue);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() || !signature) return false;
  const expected = archiveSessionSignature(expiresAt);
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function matchesArchivePasscode(candidate: unknown): boolean {
  if (!AIFA_ARCHIVE_PASSCODE || typeof candidate !== "string") return false;
  const actual = Buffer.from(candidate);
  const expected = Buffer.from(AIFA_ARCHIVE_PASSCODE);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function bearerToken(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(value);
  return match?.[1] ?? "";
}

// Slide saves and the certification redeploy share the archive admin credential
// that POST /api/archive/unlock already checks. A missing passcode matches nothing.
function requestHasInternalAccess(req: express.Request): boolean {
  if (hasArchiveAccess(req.headers.cookie)) return true;
  return matchesArchivePasscode(bearerToken(req.headers.authorization));
}

// Production waits 10 seconds between CRM polls, up to 18 times.
// The shorter values apply only while the test runner sets NODE_ENV=test.
function recheckPollIntervalMs(): number {
  if (process.env.NODE_ENV === "test") {
    const configured = Number(process.env.AIFA_RECHECK_POLL_INTERVAL_MS);
    if (Number.isFinite(configured) && configured >= 0) return configured;
  }
  return 10_000;
}

function recheckMaxPolls(): number {
  if (process.env.NODE_ENV === "test") {
    const configured = Number(process.env.AIFA_RECHECK_MAX_POLLS);
    if (Number.isInteger(configured) && configured > 0) return configured;
  }
  return 18;
}

// ─── RAILWAY SYNC TRIGGER CONFIG ────────────────────────────────────────────
const RAILWAY_TOKEN = process.env.RAILWAY_TOKEN || "";
const RAILWAY_SYNC_SERVICE_ID = process.env.RAILWAY_SYNC_SERVICE_ID || "fcf6db96-29b5-4019-b016-829b850a4eb4";
const RAILWAY_SYNC_ENVIRONMENT_ID = process.env.RAILWAY_SYNC_ENVIRONMENT_ID || "8d58f4c4-64a4-40cb-9180-2bf5df9beff0";

// ─── TWENTY CRM CONFIG ────────────────────────────────────────────────────────
const TWENTY_API_KEY = process.env.TWENTY_API_KEY || "";
const TWENTY_GRAPHQL_URL =
  "https://twenty-server-production-5cd9.up.railway.app/graphql";

// Returns the number of days between a date string (YYYY-MM-DD) and today
function daysSince(dateStr: string): number {
  const joined = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - joined.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

type EligibilityResult =
  | { eligible: true; warning?: string }
  | {
      eligible: false;
      reason: "tenure_too_short" | "not_found" | "not_active_member";
      daysRemaining?: number;
      daysCompleted?: number;
    };

async function checkEligibility(email: string): Promise<EligibilityResult> {
  if (!TWENTY_API_KEY) {
    throw new Error("TWENTY_API_KEY is not configured");
  }

  const query = `
    query CheckMember($email: String!) {
      people(filter: { emails: { primaryEmail: { eq: $email } } }, first: 1) {
        edges {
          node {
            id
            afaSubscriptionPlan
            membershipStatus
            dateJoined
            fastPassGranted
          }
        }
      }
    }
  `;

  const response = await axios.post(
    TWENTY_GRAPHQL_URL,
    { query, variables: { email: email.toLowerCase().trim() } },
    {
      headers: {
        Authorization: `Bearer ${TWENTY_API_KEY}`,
        "Content-Type": "application/json",
      },
      timeout: 10000,
    }
  );

  const edges = response.data?.data?.people?.edges ?? [];

  // Not found in CRM
  if (edges.length === 0) {
    return { eligible: false, reason: "not_found" };
  }

  const person = edges[0].node;
  const plan: string = person.afaSubscriptionPlan ?? "";
  const status: string = person.membershipStatus ?? "";
  const fastPassGranted: boolean = person.fastPassGranted === true;

  // A certification unlock already stored on the person record still opens the test.
  if (fastPassGranted) {
    return { eligible: true };
  }

  // The community is free. Anyone with an active member
  // record can take the test. Older monthly, annual, lifetime, and free
  // records stay eligible. The old 90-day monthly wait is retired.
  const haystack = `${status} ${plan}`.toLowerCase();
  if (/churn|cancel|inactive|expired|refund|past_due|paused/.test(haystack)) {
    return { eligible: false, reason: "not_active_member" };
  }

  const normalizedStatus = status.toUpperCase();
  const activeStatus = normalizedStatus === "ANNUAL_PAYING"
    || normalizedStatus === "MONTHLY_PAYING"
    || normalizedStatus === "FREE_MEMBER"
    || normalizedStatus === "ACTIVE"
    || normalizedStatus.includes("PAYING");
  const activePlan = /(annual|lifetime|monthly|free|one[- ]?time|skool|member)/.test(plan.toLowerCase());
  if (activeStatus || activePlan) {
    return { eligible: true };
  }

  return { eligible: false, reason: "not_active_member" };
}

// ─── PAID MEMBERSHIP CONFIGURATION ───────────────────────────────────────────
type MembershipBillingCycle = "monthly" | "annual";

const AIFA_MEMBERSHIP_MONTHLY_PRICE_ID = process.env.AIFA_MEMBERSHIP_MONTHLY_PRICE_ID ?? "price_1U3n1qAtNs5zyUU7yqfNuVrg";
const AIFA_MEMBERSHIP_ANNUAL_PRICE_ID = process.env.AIFA_MEMBERSHIP_ANNUAL_PRICE_ID ?? "price_1U3n22AtNs5zyUU7RW9EP9V2";
const AIFA_PAID_PURCHASE_FULFILLMENT_URL = process.env.AIFA_PAID_PURCHASE_FULFILLMENT_URL ?? "";
// Optional during staged rollout; make this required only after n8n's endpoint
// has been migrated to header authentication and validated in production.
const AIFA_PAID_PURCHASE_FULFILLMENT_TOKEN = process.env.AIFA_PAID_PURCHASE_FULFILLMENT_TOKEN ?? "";

function getMembershipPlanFromPrice(priceId: string): MembershipBillingCycle | null {
  if (priceId === AIFA_MEMBERSHIP_MONTHLY_PRICE_ID) return "monthly";
  if (priceId === AIFA_MEMBERSHIP_ANNUAL_PRICE_ID) return "annual";
  return null;
}

async function upsertPaidMembership(
  email: string,
  billingCycle: MembershipBillingCycle
): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim();
  const plan = billingCycle === "annual" ? "Annual" : "Monthly";
  const status = billingCycle === "annual" ? "ANNUAL_PAYING" : "MONTHLY_PAYING";
  const joinedAt = new Date().toISOString().split("T")[0];
  const query = `
    query FindPaidMember($email: String!) {
      people(filter: { emails: { primaryEmail: { eq: $email } } }, first: 1) {
        edges { node { id } }
      }
    }
  `;
  const findResponse = await axios.post(
    TWENTY_GRAPHQL_URL,
    { query, variables: { email: normalizedEmail } },
    { headers: { Authorization: `Bearer ${TWENTY_API_KEY}`, "Content-Type": "application/json" }, timeout: 10000 }
  );
  const edges = findResponse.data?.data?.people?.edges ?? [];
  const payload = {
    afaSubscriptionPlan: plan,
    membershipStatus: status,
    dateJoined: joinedAt,
    source: "Stripe",
  };

  if (edges.length === 0) {
    await axios.post(
      `${TWENTY_GRAPHQL_URL.replace("/graphql", "/rest/people")}`,
      { emails: { primaryEmail: normalizedEmail }, ...payload },
      { headers: { Authorization: `Bearer ${TWENTY_API_KEY}`, "Content-Type": "application/json" }, timeout: 10000 }
    );
    return;
  }

  await axios.patch(
    `${TWENTY_GRAPHQL_URL.replace("/graphql", `/rest/people/${edges[0].node.id}`)}`,
    payload,
    { headers: { Authorization: `Bearer ${TWENTY_API_KEY}`, "Content-Type": "application/json" }, timeout: 10000 }
  );
}

async function createPaidMemberInviteClaim(input: {
  email: string;
  customerName: string;
}): Promise<void> {
  if (!AIFA_SUPABASE_URL || !AIFA_SUPABASE_ANON_KEY) {
    throw new Error("AIFA Supabase invite-claim configuration is incomplete");
  }

  try {
    await axios.post(
      `${AIFA_SUPABASE_URL}/rest/v1/invite_claims`,
      {
        name: input.customerName.trim() || input.email,
        email: input.email.toLowerCase().trim(),
      },
      {
        headers: {
          apikey: AIFA_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${AIFA_SUPABASE_ANON_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        timeout: 10000,
      }
    );
  } catch (err: unknown) {
    // A paid member can legitimately re-enter the webhook path after a Stripe retry.
    // The existing claim authorizes the invite, so duplicate claims are safe to ignore.
    if (axios.isAxiosError(err) && err.response?.status === 409) return;
    throw err;
  }
}

async function sendPaidPurchasePostProcessing(input: {
  email: string;
  customerName: string;
  billingCycle: MembershipBillingCycle;
  sessionId: string;
}): Promise<void> {
  if (!AIFA_PAID_PURCHASE_FULFILLMENT_URL) {
    throw new Error("AIFA_PAID_PURCHASE_FULFILLMENT_URL is not configured");
  }

  await axios.post(
    AIFA_PAID_PURCHASE_FULFILLMENT_URL,
    paidPurchasePayloadFromCheckout({
      email: input.email,
      customerName: input.customerName,
      billingCycle: input.billingCycle,
      sessionId: input.sessionId,
    }),
    {
      headers: {
        "Content-Type": "application/json",
        ...(AIFA_PAID_PURCHASE_FULFILLMENT_TOKEN
          ? { "X-AIFA-Fulfillment-Token": AIFA_PAID_PURCHASE_FULFILLMENT_TOKEN }
          : {}),
      },
      timeout: 15000,
    }
  );
}

async function fulfillPaidPurchase(input: {
  email: string;
  customerName: string;
  billingCycle: MembershipBillingCycle;
  sessionId: string;
}): Promise<void> {
  if (paidPurchaseDeliveryMode(process.env) !== "direct") {
    await sendPaidPurchasePostProcessing(input);
    return;
  }
  const payload = paidPurchasePayloadFromCheckout({
    email: input.email,
    customerName: input.customerName,
    billingCycle: input.billingCycle,
    sessionId: input.sessionId,
  });
  try {
    await deliverPaidPurchase(payload, {
      mailer: createInquiryMailer(process.env),
      mailerlite: createMailerLiteClientFromEnv(process.env),
      alertTo: DEFAULT_ALERT_TO,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    console.error(`[paid-purchase] post-processing failed (${name})`);
  }
}

type ServerSeoPage = {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
  schema?: "collection" | "article";
  publishedDate?: string;
  modifiedDate?: string;
};

const SEO_SITE_ORIGIN = "https://www.aifilmacademy.com";
const SEO_SITE_NAME = "AI Film Academy";
const SEO_DEFAULT_IMAGE = `${SEO_SITE_ORIGIN}/assets/afa-icon-180.png`;
const SEO_DEFAULT_PAGE: ServerSeoPage = {
  title: "AI Film Academy™ | Learn AI Filmmaking and Build Your Portfolio",
  description: "Learn a director-led AI filmmaking workflow to create films, ads, trailers, and animation with practical feedback, portfolio support, events, and certification.",
  canonicalPath: "/",
};

const SEO_PUBLIC_PAGES: Record<string, ServerSeoPage> = {
  "/": SEO_DEFAULT_PAGE,
  "/membership": {
    title: "Join AI Film Academy",
    description: "Join AI Film Academy to learn a practical AI filmmaking workflow, get feedback, build portfolio-ready work, and create alongside a global community.",
  },
  "/work-with-brandon": {
    title: "Work with Brandon Patino | AI Film Academy",
    description: "Animation and edtech or business consulting with Brandon Patino. Inquiries go to brandon@aifilmacademy.com.",
  },
  "/certification-status": {
    title: "Certification status | AI Film Academy",
    description: "Enter the email you joined with to open the AI Film Academy certification test.",
    noindex: true,
  },
  "/resources": {
    title: "Free AI Filmmaking Resources | AI Film Academy",
    description: "Use AIFA’s practical AI filmmaking field guides for the full film workflow, six-shot storyboards, character consistency, Google Flow footage, and the final cut.",
    schema: "collection",
  },
  "/resources/workflows/how-to-make-an-ai-film": {
    title: "How to Make an AI Short Film: The AIFA Workflow | AI Film Academy",
    description: "Make an AI short film with AIFA’s practical workflow: character sheets, location design, shot lists, Google Flow footage, editing, music, sound, and voiceover.",
    schema: "article",
    publishedDate: "2026-09-03",
    modifiedDate: "2026-09-17",
  },
  "/resources/workflows/ai-character-consistency": {
    title: "How to Keep AI Characters Consistent Across Scenes | AI Film Academy",
    description: "Keep AI characters consistent with AIFA’s practical system: character bible, world reference, Google Flow Ingredients, approved frames, and a continuity pass before editing.",
    schema: "article",
    publishedDate: "2026-09-03",
    modifiedDate: "2026-09-03",
  },
  "/resources/templates/ai-storyboard-template": {
    title: "AI Storyboard Template for a Short Film | AI Film Academy",
    description: "Build an AI film storyboard with AIFA’s practical workflow: a six-shot Google Docs list, camera-first decisions, and a Canva Whiteboard review before Google Flow.",
    schema: "article",
    publishedDate: "2026-09-22",
    modifiedDate: "2026-09-22",
  },
  "/free-video-training": {
    title: "Free AI Filmmaking Training | AI Film Academy",
    description: "Watch free AI filmmaking training and learn the practical workflow behind portfolio-ready AI films, trailers, ads, and animation.",
  },
  "/certification": {
    title: "AI Filmmaking Certification | AI Film Academy",
    description: "Explore AI Film Academy certification and the portfolio-ready creative standards it is designed to help members demonstrate.",
  },
  "/showcase": {
    title: "AI Filmmaking Showcase | AI Film Academy",
    description: "Explore original AI filmmaking work, creator projects, and portfolio-ready visual storytelling from the AI Film Academy community.",
  },
  "/productions": {
    title: "Animation for Authors: Trailers and Pitch Decks | AI Film Academy",
    description: "For authors and book buyers: an animated pitch trailer for a book, character sheets, a storyboard, a lookbook, and a pitch deck for studio presentations.",
  },
  [ANIMATED_TRAILER_PITCH_DECK_PATH]: {
    title: ANIMATED_TRAILER_PITCH_DECK_TITLE,
    description: ANIMATED_TRAILER_PITCH_DECK_DESCRIPTION,
  },
  "/consulting": {
    title: "AI Filmmaking Consulting | AI Film Academy",
    description: "Get focused AI filmmaking consulting for creative workflow, production strategy, tools, and portfolio-ready execution.",
  },
  "/education-events": {
    title: "AI Filmmaking Education and Events | AI Film Academy",
    description: "Explore AI filmmaking education, events, and creative-learning experiences from AI Film Academy.",
  },
  "/faq": {
    title: "AI Film Academy FAQs | Course, Workflow, and Certification",
    description: "Find answers to common questions about the AI Film Academy course, AI filmmaking workflow, certification, feedback, and the creator community.",
  },
  "/contact": {
    title: "Contact AI Film Academy | Animation and Consulting",
    description: "Contact Brandon about an animation project or edtech and business consulting. The community and course are free on Skool.",
  },
  "/privacy": {
    title: "Privacy Policy | AI Film Academy",
    description: "Review the AI Film Academy privacy policy.",
    noindex: true,
  },
  "/terms": {
    title: "Terms of Service | AI Film Academy",
    description: "Review the AI Film Academy terms of service.",
    noindex: true,
  },
  "/refund-policy": {
    title: "Refund Policy | AI Film Academy",
    description: "The AI Film Academy community and course are free to join, so there is nothing to refund for joining.",
    noindex: true,
  },
  "/membership/success": {
    title: "Join the community | AI Film Academy",
    description: "The AI Film Academy community and course are free to join on Skool.",
    noindex: true,
  },
};

function escapeSeoHtml(value: string): string {
  return value.replace(/[&<>\"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] || character);
}

export function buildRouteStructuredData(canonicalUrl: string, page: ServerSeoPage): string {
  const organization = {
    "@type": "Organization",
    "@id": `${SEO_SITE_ORIGIN}/#organization`,
    name: SEO_SITE_NAME,
    url: SEO_SITE_ORIGIN,
    logo: SEO_DEFAULT_IMAGE,
    description: SEO_DEFAULT_PAGE.description,
    sameAs: ["https://www.instagram.com/theaifilmacademy/", "https://www.skool.com/aifilmacademy"],
    contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: "brandon@aifilmacademy.com" },
  };
  const website = {
    "@type": "WebSite",
    "@id": `${SEO_SITE_ORIGIN}/#website`,
    url: SEO_SITE_ORIGIN,
    name: SEO_SITE_NAME,
    publisher: { "@id": `${SEO_SITE_ORIGIN}/#organization` },
  };

  if (canonicalUrl === `${SEO_SITE_ORIGIN}/`) {
    return JSON.stringify({ "@context": "https://schema.org", "@graph": [organization, website] }).replace(/</g, "\\u003c");
  }

  const webPage = {
    "@type": page.schema === "collection" ? "CollectionPage" : "WebPage",
    "@id": `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: page.title,
    description: page.description,
    isPartOf: { "@id": `${SEO_SITE_ORIGIN}/#website` },
    about: { "@id": `${SEO_SITE_ORIGIN}/#organization` },
  };
  const crumbs = [
    { "@type": "ListItem", position: 1, name: "AI Film Academy", item: SEO_SITE_ORIGIN },
    ...(page.schema ? [{ "@type": "ListItem", position: 2, name: "Resources", item: `${SEO_SITE_ORIGIN}/resources` }] : []),
    ...(canonicalUrl !== `${SEO_SITE_ORIGIN}/resources` && page.schema
      ? [{ "@type": "ListItem", position: 3, name: page.title.replace(/\s+\|\s+AI Film Academy$/, ""), item: canonicalUrl }]
      : []),
  ];
  const graph: Array<Record<string, unknown>> = [organization, website, webPage];

  if (canonicalUrl === `${SEO_SITE_ORIGIN}/free-video-training`) {
    graph.push({
      "@type": "Course",
      "@id": `${canonicalUrl}#course`,
      name: "Free AI Filmmaking Training",
      description: page.description,
      url: canonicalUrl,
      provider: { "@id": `${SEO_SITE_ORIGIN}/#organization` },
      isAccessibleForFree: true,
      inLanguage: "en",
      offers: { "@type": "Offer", category: "Free", price: "0", priceCurrency: "USD", url: canonicalUrl },
    });
  }

  if (page.schema === "collection") {
    graph.push(
      {
        "@type": "ItemList",
        "@id": `${canonicalUrl}#workflow-library`,
        name: "AIFA Filmmaking Workflow Library",
        numberOfItems: 3,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "How to Make an AI Short Film", item: `${SEO_SITE_ORIGIN}/resources/workflows/how-to-make-an-ai-film` },
          { "@type": "ListItem", position: 2, name: "AI Storyboard Template for a Short Film", item: `${SEO_SITE_ORIGIN}/resources/templates/ai-storyboard-template` },
          { "@type": "ListItem", position: 3, name: "How to Keep AI Characters Consistent Across Scenes", item: `${SEO_SITE_ORIGIN}/resources/workflows/ai-character-consistency` },
        ],
      },
      { "@type": "BreadcrumbList", itemListElement: crumbs },
    );
  }

  if (page.schema === "article") {
    graph.push(
      {
        "@type": "Article",
        "@id": `${canonicalUrl}#article`,
        headline: page.title.replace(/\s+\|\s+AI Film Academy$/, ""),
        description: page.description,
        mainEntityOfPage: { "@id": `${canonicalUrl}#webpage` },
        author: { "@id": `${SEO_SITE_ORIGIN}/#organization` },
        publisher: { "@id": `${SEO_SITE_ORIGIN}/#organization` },
        ...(page.publishedDate ? { datePublished: page.publishedDate } : {}),
        ...(page.modifiedDate ? { dateModified: page.modifiedDate } : {}),
      },
      { "@type": "BreadcrumbList", itemListElement: crumbs },
    );
  }

  if (canonicalUrl === `${SEO_SITE_ORIGIN}/productions`) {
    graph.push({
      "@type": "Service",
      "@id": `${canonicalUrl}#service`,
      name: page.title.replace(/\s+\|\s+AI Film Academy$/, ""),
      description: page.description,
      url: canonicalUrl,
      provider: {
        "@type": "Organization",
        "@id": `${SEO_SITE_ORIGIN}/#organization`,
        name: SEO_SITE_NAME,
        url: SEO_SITE_ORIGIN,
      },
    });
  }

  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

function resolveSeoPage(pathname: string): { normalizedPath: string; page: ServerSeoPage } {
  const normalizedPath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "") || "/";
  const privateRoute = normalizedPath === "/connect" || normalizedPath.startsWith("/lessons/") || normalizedPath.startsWith("/genjam") || normalizedPath.startsWith("/internal/slide-archive") || ["/lpv3", "/anthum-exclusive", "/live-exclusive", "/refund-policy", "/terms", "/privacy", "/membership/success", "/internal/lessons"].includes(normalizedPath);
  const page = SEO_PUBLIC_PAGES[normalizedPath] ?? (privateRoute
    ? { title: "AI Film Academy", description: "AI Film Academy creator experience.", noindex: true }
    : { title: "Page Not Found | AI Film Academy", description: "The requested AI Film Academy page could not be found.", noindex: true });
  return { normalizedPath, page };
}

export function routeSeoHead(pathname: string): string {
  const { normalizedPath, page } = resolveSeoPage(pathname);
  const canonicalPath = page.canonicalPath ?? normalizedPath;
  const canonicalUrl = `${SEO_SITE_ORIGIN}${canonicalPath === "/" ? "/" : canonicalPath}`;
  const robots = page.noindex ? "noindex,follow" : "index,follow";
  const ogType = page.schema === "article" ? "article" : "website";
  const structuredData = normalizedPath === ANIMATED_TRAILER_PITCH_DECK_PATH
    ? JSON.stringify(ANIMATED_TRAILER_PITCH_DECK_JSON_LD).replace(/</g, "\\u003c")
    : buildRouteStructuredData(canonicalUrl, page);
  return [
    `<title>${escapeSeoHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeSeoHtml(page.description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${canonicalUrl}" />`,
    `<meta property="og:title" content="${escapeSeoHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeSeoHtml(page.description)}" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    `<meta property="og:site_name" content="${SEO_SITE_NAME}" />`,
    `<meta property="og:image" content="${SEO_DEFAULT_IMAGE}" />`,
    '<meta name="twitter:card" content="summary" />',
    `<meta name="twitter:title" content="${escapeSeoHtml(page.title)}" />`,
    `<meta name="twitter:description" content="${escapeSeoHtml(page.description)}" />`,
    `<meta name="twitter:image" content="${SEO_DEFAULT_IMAGE}" />`,
    `<script id="aifa-seo-structured-data" type="application/ld+json">${structuredData}</script>`,
  ].join("\n    ");
}

const SPA_DOCUMENT_PATHS = new Set([
  "/",
  "/faq",
  "/showcase",
  "/connect",
  "/consulting",
  "/certification",
  "/certification-status",
  "/internal/lessons",
  "/free-video-training",
  "/resources",
  "/resources/workflows/how-to-make-an-ai-film",
  "/resources/workflows/ai-character-consistency",
  "/resources/templates/ai-storyboard-template",
  "/membership/success",
  "/refund-policy",
  "/terms",
  "/privacy",
  "/contact",
  "/productions",
  "/work-with-brandon",
  ANIMATED_TRAILER_PITCH_DECK_PATH,
  "/cref",
  "/genjam/character-sheet",
  "/genjam/submit",
  "/genjam/better-youth-timer",
  "/genjam/better-youth-0829",
  "/events",
  "/404",
]);

function isSpaDocumentPath(pathname: string): boolean {
  const normalized = pathname === "/" ? "/" : pathname.replace(/\/+$/, "") || "/";
  if (SPA_DOCUMENT_PATHS.has(normalized)) return true;
  if (normalized.startsWith("/lessons/") && normalized.length > "/lessons/".length) return true;
  if (normalized === "/internal/slide-archive" || normalized.startsWith("/internal/slide-archive/")) return true;
  return false;
}

/** Serves the React shell with this request's title, canonical, JSON-LD, and prerendered body already in the HTML. */
export function attachSpaDocuments(
  app: express.Express,
  indexTemplate: string,
  prerendered: ReadonlyMap<string, string> = new Map(),
): void {
  app.get("*", (req, res) => {
    if (req.path.length > 1 && req.path.endsWith("/") && isSpaDocumentPath(req.path)) {
      const normalized = normalizePublicPath(req.path);
      const queryAt = req.originalUrl.indexOf("?");
      const query = queryAt === -1 ? "" : req.originalUrl.slice(queryAt);
      const location = `${normalized}${query}`;
      if (normalized.startsWith("/") && !normalized.startsWith("//") && !/[\u0000-\u001F\u007F]/.test(location)) {
        res.redirect(301, location);
        return;
      }
    }
    const known = isSpaDocumentPath(req.path);
    const withHead = indexTemplate.replace(
      /<!-- AIFA_SEO_HEAD_START -->[\s\S]*?<!-- AIFA_SEO_HEAD_END -->/,
      `<!-- AIFA_SEO_HEAD_START -->\n    ${routeSeoHead(req.path)}\n    <!-- AIFA_SEO_HEAD_END -->`
    );
    const { page: seoPage } = resolveSeoPage(req.path);
    const normalized = normalizePublicPath(req.path);
    const markup = prerendered.get(normalized) ?? (known ? undefined : prerendered.get("/404"));
    const pageHtml = markup
      ? injectPrerenderedRoot(withHead, markup)
      : known && !seoPage.noindex
        ? withCrawlFallback(withHead, seoPage)
        : withHead;
    res.status(known ? 200 : 404).type("html").send(pageHtml);
  });
}

// ─── SERVER ───────────────────────────────────────────────────────────────────
export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(securityHeaders);

  // Redirect the bare host to www for every path and query string.
  // Railway often puts the public host in x-forwarded-host and may include a port.
  app.use((req, res, next) => {
    const forwarded = req.headers["x-forwarded-host"];
    const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const rawHost = (forwardedValue && forwardedValue.trim()) || req.headers.host || "";
    const host = rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
    if (host === "aifilmacademy.com") {
      res.redirect(301, `https://www.aifilmacademy.com${req.originalUrl}`);
      return;
    }
    next();
  });

  // Raw body needed for Stripe webhook signature verification
  app.use("/api/stripe-webhook", express.raw({ type: "application/json" }));

  // Parse JSON bodies for all other API routes
  app.use(express.json());

  // Auto-invites are retired. The community is free to join on Skool.
  // The route name is kept so an old client gets a clear closed response.
  app.post("/api/skool-invite", (_req, res) => {
    res.status(410).json({
      success: false,
      error: `Skool auto-invites are retired; join free at ${SKOOL_MEMBERSHIP_URL}`,
    });
  });

  // Inquiry forms post here so the n8n webhook URL never ships in the browser bundle.
  app.post("/api/inquiry", handleInquiry);

  // Free Video Training signups post here so the n8n webhook URL never ships in the browser bundle.
  app.post("/api/free-training", handleFreeTraining);

  // ── PRIVATE SLIDE ARCHIVE ─────────────────────────────────────────────────
  // The archive uses a short, server-signed httpOnly session after a valid
  // internal passcode entry. Video bytes are proxied through this same session;
  // no Camera Motion MP4 paths or storage credentials are exposed in the client.
  app.post("/api/archive/unlock", (req, res) => {
    if (!AIFA_ARCHIVE_SESSION_SECRET) {
      console.error("[archive] AIFA_ARCHIVE_SESSION_SECRET is not set. Archive sign-in is disabled.");
      res.status(503).json({ error: "Archive sign-in is not configured." });
      return;
    }
    const attemptKey = req.ip || req.socket.remoteAddress || "unknown";
    const lockedForSeconds = archiveUnlockLockSeconds(attemptKey);
    if (lockedForSeconds > 0) {
      res.setHeader("Retry-After", String(lockedForSeconds));
      res.status(429).json({ error: "Too many incorrect attempts. Please try again later." });
      return;
    }
    if (!matchesArchivePasscode(req.body?.passcode)) {
      recordArchiveUnlockFailure(attemptKey);
      res.status(401).json({ error: "Incorrect passcode." });
      return;
    }
    clearArchiveUnlockFailures(attemptKey);
    res.setHeader("Set-Cookie", `${AIFA_ARCHIVE_COOKIE}=${createArchiveSession()}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${AIFA_ARCHIVE_SESSION_MAX_AGE_SECONDS}`);
    res.json({ authorized: true });
  });

  app.get("/api/archive/session", (req, res) => {
    res.json({ authorized: hasArchiveAccess(req.headers.cookie) });
  });

  app.post("/api/archive/logout", (_req, res) => {
    res.setHeader("Set-Cookie", `${AIFA_ARCHIVE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
    res.json({ authorized: false });
  });

  app.get("/api/archive/media/:asset", async (req, res) => {
    if (!hasArchiveAccess(req.headers.cookie)) {
      res.status(401).json({ error: "Archive access required." });
      return;
    }
    const asset = String(req.params.asset ?? "");
    const storagePath = AIFA_ARCHIVE_MEDIA.get(asset);
    if (!storagePath) {
      res.status(404).json({ error: "Archive media not found." });
      return;
    }
    const storageKey = AIFA_SUPABASE_SERVICE_ROLE_KEY || AIFA_SUPABASE_ANON_KEY;
    if (!AIFA_SUPABASE_URL || !storageKey) {
      res.status(503).json({ error: "Private archive media is not configured." });
      return;
    }
    try {
      const upstream = await axios.get(
        `${AIFA_SUPABASE_URL}/storage/v1/object/aifa-slide-archive/${storagePath.split("/").map(encodeURIComponent).join("/")}`,
        {
          responseType: "stream",
          headers: { apikey: storageKey, Authorization: `Bearer ${storageKey}` },
          timeout: 30000,
        }
      );
      res.status(200);
      res.setHeader("Content-Type", String(upstream.headers["content-type"] || "video/mp4"));
      if (upstream.headers["content-length"]) res.setHeader("Content-Length", String(upstream.headers["content-length"]));
      res.setHeader("Cache-Control", "private, max-age=300");
      upstream.data.pipe(res);
    } catch (error) {
      console.error("[archive-media] Private media retrieval failed:", error);
      res.status(502).json({ error: "Private archive media could not be loaded." });
    }
  });

  // ── CERTIFICATION ELIGIBILITY CHECK ──────────────────────────────────────
  app.post("/api/check-certification-eligibility", async (req, res) => {
    const { email } = req.body ?? {};

    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Valid email is required." });
      return;
    }

    if (!TWENTY_API_KEY) {
      console.error("[cert-gate] TWENTY_API_KEY is not configured");
      res.status(503).json({ eligible: false, error: "Eligibility check is not configured." });
      return;
    }

    try {
      const result = await checkEligibility(email);
      res.json(result);
    } catch (err: unknown) {
      console.error("[cert-gate] CRM lookup failed:", err);
      res.status(503).json({ eligible: false, error: "Eligibility check is unavailable." });
    }
  });

  // Paid signups are closed. The community is free on Skool.
  // The route name is kept so an old client gets a clear closed response.
  // Legacy Stripe webhooks below still record an old renewal if Stripe sends one.
  app.post("/api/create-membership-checkout", async (_req, res) => {
    res.status(410).json({
      error: "The AI Film Academy community is free to join on Skool. This site does not take payment.",
    });
  });

  // ── STRIPE PAID MEMBERSHIP WEBHOOK ─────────────────────────────────────────
  // Stripe may still send a completed session event for an old signup.
  // We verify the signature, confirm the price, then record the membership.
  app.post("/api/stripe-webhook", async (req, res) => {
    const sig = req.headers["stripe-signature"] as string;
    const rawBody = req.body as Buffer;

    const webhookSecrets = [STRIPE_WEBHOOK_SECRET, STRIPE_WEBHOOK_SECRET_PREVIOUS].filter(Boolean);
    if (!webhookSecrets.length) {
      console.error("[stripe-webhook] No signing secret configured");
      res.status(503).json({ error: "Webhook verification is not configured" });
      return;
    }

    try {
      if (!sig || !Buffer.isBuffer(rawBody)) {
        res.status(400).json({ error: "Invalid signature format" });
        return;
      }
      const timestamp = sig.split(",").find((part) => part.startsWith("t="))?.slice(2);
      const signatures = sig
        .split(",")
        .filter((part) => part.startsWith("v1="))
        .map((part) => part.slice(3));
      if (!timestamp || !signatures.length) {
        res.status(400).json({ error: "Invalid signature format" });
        return;
      }
      const payload = `${timestamp}.${rawBody.toString("utf8")}`;
      const signatureMatches = webhookSecrets.some((secret) => {
        const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
        return signatures.some((signature) =>
          signature.length === expected.length &&
          crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
        );
      });
      if (!signatureMatches) {
        console.error("[stripe-webhook] Signature mismatch");
        res.status(400).json({ error: "Signature verification failed" });
        return;
      }
      // Reject old or far-future signed requests so a captured webhook cannot be replayed later
      // (Stripe's own libraries use the same 5-minute default tolerance).
      const signedAtSeconds = Number(timestamp);
      const ageSeconds = Math.abs(Date.now() / 1000 - signedAtSeconds);
      if (!Number.isFinite(signedAtSeconds) || ageSeconds > STRIPE_WEBHOOK_TOLERANCE_SECONDS) {
        console.error("[stripe-webhook] Timestamp outside tolerance");
        res.status(400).json({ error: "Signature timestamp outside tolerance" });
        return;
      }
    } catch (err) {
      console.error("[stripe-webhook] Signature error:", err);
      res.status(400).json({ error: "Signature error" });
      return;
    }

    let event: { id?: string; type: string; data: { object: Record<string, unknown> } };
    try {
      event = JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.status(400).json({ error: "Invalid JSON" });
      return;
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const email =
        (session.customer_email as string) ??
        ((session.customer_details as Record<string, unknown>)?.email as string) ??
        "";
      const customerName =
        ((session.customer_details as Record<string, unknown>)?.name as string) ??
        "";

      // Confirm the Stripe price through line items.
      // Fulfillment must never rely on browser-provided price or product details.
      let paidMembershipCycle: MembershipBillingCycle | null = null;
      try {
        if (STRIPE_SECRET_KEY && session.id) {
          const lineResp = await axios.get(
            `https://api.stripe.com/v1/checkout/sessions/${session.id}/line_items`,
            {
              headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` },
              timeout: 10000,
            }
          );
          const items = lineResp.data?.data ?? [];
          for (const item of items as Record<string, unknown>[]) {
            const priceId = (item.price as Record<string, unknown>)?.id as string | undefined;
            if (priceId) {
              const cycle = getMembershipPlanFromPrice(priceId);
              if (cycle) paidMembershipCycle = cycle;
            }
          }
        }
      } catch (err) {
        console.error("[stripe-webhook] Line item check failed:", err);
        res.status(500).json({ error: "Could not confirm the Stripe price." });
        return;
      }

      if (paidMembershipCycle && email) {
        try {
          await upsertPaidMembership(email, paidMembershipCycle);
          await createPaidMemberInviteClaim({
            email,
            customerName,
          });
          await fulfillPaidPurchase({
            email,
            customerName,
            billingCycle: paidMembershipCycle,
            sessionId: String(session.id ?? ""),
          });
          console.log(`[stripe-webhook] ${paidMembershipCycle} membership fulfilled for ${email}`);
        } catch (err) {
          console.error(`[stripe-webhook] Paid membership fulfillment failed for ${email}:`, err);
          res.status(500).json({ error: "Membership fulfillment failed; Stripe will retry this event." });
          return;
        }
      } else {
        console.log(`[stripe-webhook] Skipping session ${String(session.id ?? "")}. No configured price or no email.`);
      }
    }

    res.json({ received: true });
  });

  // ── MANUAL RE-CHECK ("I just upgraded on Skool") ─────────────────────────
  // When a user clicks "I just upgraded on Skool", this endpoint:
  // 1. Triggers the Railway cron job to run the full Skool→CRM sync immediately
  // 2. Polls the CRM every 10 seconds for up to 3 minutes waiting for the plan to flip
  // 3. Returns eligible=true as soon as the CRM shows Annual/Lifetime, or the
  //    current gate result if the sync completes but plan hasn't changed.
  app.post("/api/recheck-certification-eligibility", async (req, res) => {
    if (!requestHasInternalAccess(req)) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!RAILWAY_TOKEN || !TWENTY_API_KEY) {
      console.error("[recheck] Refusing to run because RAILWAY_TOKEN or TWENTY_API_KEY is not configured");
      res.status(503).json({ error: "Recheck is not configured." });
      return;
    }

    const { email } = req.body ?? {};

    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Valid email is required." });
      return;
    }

    // Step 1: Trigger the Railway sync job immediately
    let syncTriggered = false;
    try {
      const railwayMutation = `
        mutation TriggerSync($serviceId: String!, $environmentId: String!) {
          serviceInstanceDeploy(serviceId: $serviceId, environmentId: $environmentId)
        }
      `;
      const railwayResp = await axios.post(
        "https://backboard.railway.app/graphql/v2",
        {
          query: railwayMutation,
          variables: {
            serviceId: RAILWAY_SYNC_SERVICE_ID,
            environmentId: RAILWAY_SYNC_ENVIRONMENT_ID,
          },
        },
        {
          headers: {
            Authorization: `Bearer ${RAILWAY_TOKEN}`,
            "Content-Type": "application/json",
          },
          timeout: 15000,
        }
      );
      syncTriggered = railwayResp.data?.data?.serviceInstanceDeploy === true;
      console.log(`[recheck] Railway sync triggered for ${email}: ${syncTriggered}`);
    } catch (err) {
      console.error("[recheck] Railway trigger failed:", err);
      // Non-fatal — fall through to CRM poll
    }

    // Step 2: Poll CRM every 10 seconds for up to 3 minutes (18 attempts)
    // The sync takes ~60-90 seconds on Railway. We poll until it flips or we time out.
    const MAX_POLLS = recheckMaxPolls();
    const POLL_INTERVAL_MS = recheckPollIntervalMs();

    for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
      // Wait before polling (give sync time to start on first attempt)
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));

      try {
        const result = await checkEligibility(email);
        console.log(`[recheck] Poll ${attempt + 1}/${MAX_POLLS} for ${email}: eligible=${result.eligible}`);

        if (result.eligible) {
          // Plan has flipped — return success immediately
          res.json({ ...result, rechecked: true, syncTriggered, pollAttempts: attempt + 1 });
          return;
        }

        // If this is the last attempt, return whatever we have
        if (attempt === MAX_POLLS - 1) {
          res.json({
            ...result,
            rechecked: true,
            syncTriggered,
            pollAttempts: MAX_POLLS,
            message: syncTriggered
              ? "Sync ran but plan hasn't updated yet. Please allow a few more minutes and try again."
              : "Could not trigger sync. Please try again in a few minutes.",
          });
          return;
        }
      } catch (err) {
        console.error(`[recheck] Poll ${attempt + 1} CRM lookup failed:`, err);
        // Continue polling
      }
    }

    // Fallback (should not reach here)
    res.json({ eligible: false, reason: "not_active_member", rechecked: true, syncTriggered });
  });

  // Save edited slide HTML back to disk. Callers must already hold the archive
  // admin session, or present that same passcode as a bearer token.
  app.post("/api/slides/save", async (req, res) => {
    if (!requestHasInternalAccess(req)) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const { deck, slideId, html } = req.body ?? {};
    const ALLOWED_DECKS = ["week1", "week4"];
    if (!deck || !slideId || !html || !ALLOWED_DECKS.includes(deck)) {
      res.status(400).json({ error: "Invalid request" });
      return;
    }
    // Sanitize slideId — only allow alphanumeric, underscore, hyphen
    if (!/^[a-zA-Z0-9_-]+$/.test(slideId)) {
      res.status(400).json({ error: "Invalid slideId" });
      return;
    }
    const staticPath =
      process.env.NODE_ENV === "production"
        ? path.resolve(__dirname, "public")
        : path.resolve(__dirname, "..", "dist", "public");
    const slidePath = path.join(staticPath, "slides", deck, `${slideId}.html`);
    try {
      await fs.promises.writeFile(slidePath, html, "utf8");
      console.log(`[slide-save] Saved ${deck}/${slideId}.html`);
      res.json({ ok: true });
    } catch (err) {
      console.error("[slide-save] Error:", err);
      res.status(500).json({ error: "Failed to save slide" });
    }
  });

  // Retired resource: the latest AIFA resource standard requires worked examples or usable prompts rather than a blank worksheet.
  // Preserve the reader path and any early discovery while routing to the stronger continuity field guide.
  app.get("/resources/templates/ai-character-bible", (_req, res) => {
    res.redirect(301, "/resources/workflows/ai-character-consistency");
  });

  // The public membership offer is now owned by Skool. Preserve affiliate
  // attribution for legacy links while keeping the retired website route usable.
  function skoolAboutUrl(req: express.Request): string {
    const ref = typeof req.query.ref === "string" ? req.query.ref.trim() : "";
    return ref ? `${SKOOL_MEMBERSHIP_URL}?ref=${encodeURIComponent(ref)}` : SKOOL_MEMBERSHIP_URL;
  }

  app.get("/membership", (req, res) => {
    res.redirect(302, skoolAboutUrl(req));
  });

  // Retired landing page. Send it to the free Skool community page.
  app.get("/lpv3", (req, res) => {
    res.redirect(301, skoolAboutUrl(req));
  });

  // Retired GenJam offer page. Send it to the free Skool community page.
  app.get("/genjam-offer", (req, res) => {
    res.redirect(302, skoolAboutUrl(req));
  });

  // Retired free-claim and countdown pages. Homepage, because they were not the paid course.
  app.get(["/live-exclusive", "/anthum-exclusive", "/genjam-freebie", "/masterclass"], (req, res) => {
    const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, `/${query}`);
  });

  // Scattered high-ticket URLs whose offer is now on one page.
  app.get(["/education-events", "/work-with-us"], (_req, res) => {
    res.redirect(301, "/work-with-brandon");
  });

  // Retired consulting URL. Keep the rest of the path and the query string.
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    const pathname = req.path;
    if (pathname !== "/consulting" && !pathname.startsWith("/consulting/")) {
      next();
      return;
    }
    const suffix = pathname.slice("/consulting".length);
    const queryAt = req.originalUrl.indexOf("?");
    const search = queryAt === -1 ? "" : req.originalUrl.slice(queryAt);
    const location = `/work-with-brandon${suffix}${search}`;
    if (!location.startsWith("/work-with-brandon") || /[\u0000-\u001F\u007F]/.test(location)) {
      next();
      return;
    }
    res.redirect(301, location);
  });

  // Lightweight readiness endpoint for external uptime checks.
  // No authentication, customer data, configuration, or internal details are exposed.
  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  return app;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
}

async function startServer() {
  const app = createApp();
  const server = createServer(app);

  // Serve static files from dist/public in production
  const staticPath =
    process.env.NODE_ENV === "production"
      ? path.resolve(__dirname, "public")
      : path.resolve(__dirname, "..", "dist", "public");

  const indexTemplatePath = path.join(staticPath, "index.html");
  const indexTemplate = await fs.promises.readFile(indexTemplatePath, "utf8");
  const prerendered = await readPrerenderedPages(path.resolve(path.dirname(staticPath), "prerender.json"));

  // Keep asset responses static, while route documents receive canonical metadata before JavaScript executes.
  app.use(express.static(staticPath, { index: false, setHeaders: staticAssetHeaders }));

  // Public routes also get the rendered page in #root so clients that do not run JavaScript see the copy.
  attachSpaDocuments(app, indexTemplate, prerendered);


  const port = process.env.PORT || 3000;

  server.listen(port, () => {
    console.log(`Node ${process.version}`);
    console.log(`Server running on http://localhost:${port}/`);
    startInquiryMaintenance();
  });
}

if (!process.env.VITEST && isMainModule()) {
  startServer().catch(console.error);
}
