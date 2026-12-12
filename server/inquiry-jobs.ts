import { alertRecipient, digestRecipient, inquiryDeliveryMode, shadowInbox } from "./delivery-mode";
import { renderInquiryAlert, renderInquiryAutoreply, renderInquiryDigest, SHADOW_SUBJECT_PREFIX } from "./inquiry-email";
import { INQUIRY_MAIL_MAX_ATTEMPTS, isDigestSendWindow, digestRunKey, retryIsDue } from "./inquiry-schedule";
import { createSupabaseInquiryStore, type InquiryStore, type StoredInquiry } from "./inquiry-store";
import { createInquiryMailer, type InquiryMailer } from "./mailer";
import { sameMailbox, singleEmail } from "./mail-safety";

export type InquiryRuntime = {
  env?: NodeJS.ProcessEnv;
  store?: InquiryStore;
  mailer?: InquiryMailer;
};

const VISITOR_ERROR = "We could not send your inquiry right now. Please try again shortly.";

export function resolveInquiryRuntime(runtime: unknown): InquiryRuntime & { env: NodeJS.ProcessEnv } {
  if (!runtime || typeof runtime !== "object") return { env: process.env };
  const record = runtime as InquiryRuntime;
  const env = record.env && typeof record.env === "object" ? record.env : process.env;
  return { env, store: record.store, mailer: record.mailer };
}

function logFailure(scope: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "Error";
  let code = "";
  if (typeof error === "object" && error && "code" in error && (error as { code?: unknown }).code != null) {
    code = ` ${String((error as { code?: unknown }).code).slice(0, 40)}`;
  }
  console.error(`[inquiry] ${scope} failed (${name}${code})`);
}

function blockShadow(reason: "missing" | "lead"): void {
  console.error(
    reason === "lead"
      ? "[inquiry] Shadow delivery blocked because the recipient matched the lead."
      : "[inquiry] Shadow delivery blocked because AIFA_SHADOW_TO is not a single email address.",
  );
}

async function sendClaimed(
  claim: () => Promise<boolean>,
  release: () => Promise<void>,
  send: () => Promise<void>,
  scope: string,
): Promise<void> {
  const claimed = await claim();
  if (!claimed) return;
  try {
    await send();
  } catch (error) {
    try {
      await release();
    } catch (releaseError) {
      logFailure(`${scope} release`, releaseError);
    }
    logFailure(scope, error);
  }
}

export async function deliverStoredInquiry(row: StoredInquiry, runtime: InquiryRuntime): Promise<void> {
  const env = runtime.env ?? process.env;
  const mode = inquiryDeliveryMode(env);
  if (mode === "n8n") return;
  const store = runtime.store;
  if (!store) return;
  const mailer = runtime.mailer ?? createInquiryMailer(env);
  if (!mailer) {
    console.error("[inquiry] Mail transport is not configured.");
    return;
  }

  const lead = row.fields.email?.trim() ?? "";
  const shadowRoute = mode === "shadow" || row.shadow;
  if (shadowRoute) {
    if (row.alertSentAt || row.alertAttempts >= INQUIRY_MAIL_MAX_ATTEMPTS) return;
    const to = shadowInbox(env);
    if (!to) {
      blockShadow("missing");
      return;
    }
    if (lead && sameMailbox(to, lead)) {
      blockShadow("lead");
      return;
    }
    const rendered = renderInquiryAlert({ formType: row.formType, fields: row.fields });
    await sendClaimed(
      () => store.claimAlert(row.id, new Date().toISOString()),
      () => store.releaseAlert(row.id),
      () =>
        mailer.sendAlert({
          to,
          subject: `${SHADOW_SUBJECT_PREFIX}${rendered.subject}`,
          html: rendered.html,
          text: rendered.text,
        }),
      "shadow alert",
    );
    return;
  }

  if (!row.alertSentAt && row.alertAttempts < INQUIRY_MAIL_MAX_ATTEMPTS) {
    const rendered = renderInquiryAlert({ formType: row.formType, fields: row.fields });
    await sendClaimed(
      () => store.claimAlert(row.id, new Date().toISOString()),
      () => store.releaseAlert(row.id),
      () =>
        mailer.sendAlert({
          to: alertRecipient(env),
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        }),
      "inquiry alert",
    );
  }

  if (row.autoreplySentAt || row.autoreplyAttempts >= INQUIRY_MAIL_MAX_ATTEMPTS) return;
  const leadAddress = singleEmail(lead);
  if (!leadAddress) {
    console.error("[inquiry] Auto-reply skipped because the lead email was missing.");
    return;
  }
  const autoreply = renderInquiryAutoreply({ name: row.fields.name ?? "", formType: row.formType });
  const replyTo = singleEmail(env.AIFA_MAIL_ALERT_USER) ?? autoreply.replyTo;
  await sendClaimed(
    () => store.claimAutoreply(row.id, new Date().toISOString()),
    () => store.releaseAutoreply(row.id),
    () =>
      mailer.sendAlert({
        to: leadAddress,
        subject: autoreply.subject,
        html: autoreply.html,
        text: autoreply.text,
        replyTo,
      }),
    "auto-reply",
  );
}

export async function acceptInquiry(
  formType: string,
  fields: Record<string, string>,
  runtime: InquiryRuntime,
  forward: () => Promise<{ ok: true } | { ok: false; status: number; error: string }>,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const env = runtime.env ?? process.env;
  const mode = inquiryDeliveryMode(env);
  if (mode === "n8n") return forward();

  const store = runtime.store ?? createSupabaseInquiryStore(env);
  if (!store) {
    if (mode === "direct") {
      console.error("[inquiry] Inquiry store is not configured.");
      return { ok: false, status: 503, error: VISITOR_ERROR };
    }
    console.error("[inquiry] Inquiry store is not configured. Continuing with n8n delivery only.");
    return forward();
  }

  let row: StoredInquiry;
  try {
    row = await store.insert({
      formType,
      fields,
      shadow: mode === "shadow",
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    logFailure("store inquiry", error);
    if (mode === "direct") return { ok: false, status: 502, error: VISITOR_ERROR };
    return forward();
  }

  const delivery = deliverStoredInquiry(row, { ...runtime, env, store }).catch((error) => {
    logFailure("deliver inquiry", error);
  });
  if (mode === "shadow") {
    const [forwarded] = await Promise.all([forward(), delivery]);
    return forwarded;
  }
  await delivery;
  return { ok: true };
}

export async function runInquiryRetryTick(now: Date, runtime: InquiryRuntime = {}): Promise<void> {
  const env = runtime.env ?? process.env;
  if (inquiryDeliveryMode(env) === "n8n") return;
  const store = runtime.store ?? createSupabaseInquiryStore(env);
  if (!store) return;
  const rows = await store.listNeedingDelivery(INQUIRY_MAIL_MAX_ATTEMPTS);
  for (const row of rows) {
    await deliverStoredInquiry(row, { ...runtime, env, store });
  }
}

export async function runDigestTick(now: Date, runtime: InquiryRuntime = {}): Promise<"sent" | "skipped"> {
  const env = runtime.env ?? process.env;
  const mode = inquiryDeliveryMode(env);
  if (mode === "n8n" || !isDigestSendWindow(now)) return "skipped";
  const store = runtime.store ?? createSupabaseInquiryStore(env);
  if (!store) {
    console.error("[inquiry] Digest skipped because the inquiry store is not configured.");
    return "skipped";
  }
  const shadow = mode === "shadow";
  const recipient = shadow ? shadowInbox(env) : digestRecipient(env);
  if (!recipient) {
    blockShadow("missing");
    return "skipped";
  }
  const rows = await store.listUndigested(shadow);
  if (rows.length === 0) return "skipped";
  if (shadow && rows.some((row) => row.fields.email && sameMailbox(row.fields.email, recipient))) {
    blockShadow("lead");
    return "skipped";
  }
  const runKey = digestRunKey(now);
  const claimed = await store.claimDigestRun(runKey, now.toISOString());
  if (!claimed) return "skipped";
  const mailer = runtime.mailer ?? createInquiryMailer(env);
  if (!mailer) {
    await store.releaseDigestRun(runKey);
    console.error("[inquiry] Mail transport is not configured.");
    return "skipped";
  }
  try {
    const rendered = renderInquiryDigest(
      rows.map((row) => ({ formType: row.formType, fields: row.fields, createdAt: row.createdAt })),
    );
    await mailer.sendDigest({
      to: recipient,
      subject: shadow ? `${SHADOW_SUBJECT_PREFIX}${rendered.subject}` : rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  } catch (error) {
    try {
      await store.releaseDigestRun(runKey);
    } catch (releaseError) {
      logFailure("digest release", releaseError);
    }
    logFailure("digest", error);
    return "skipped";
  }
  try {
    await store.markDigested(
      rows.map((row) => row.id),
      now.toISOString(),
    );
  } catch (error) {
    logFailure("digest mark", error);
  }
  return "sent";
}

export function startInquiryMaintenance(runtime: InquiryRuntime = {}): () => void {
  let lastRetryMs = 0;
  const tick = () => {
    const now = new Date();
    const retry = retryIsDue(now.getTime(), lastRetryMs);
    if (retry) lastRetryMs = now.getTime();
    void (async () => {
      if (retry) await runInquiryRetryTick(now, runtime);
      await runDigestTick(now, runtime);
    })().catch((error) => {
      logFailure("maintenance", error);
    });
  };
  const timer = setInterval(tick, 60_000);
  if (typeof timer.unref === "function") timer.unref();
  tick();
  return () => clearInterval(timer);
}
