import type { InquiryMailer } from "./mailer";
import type { MailerLiteClient, PaidBillingCycle } from "./mailerlite";
import { singleEmail } from "./mail-safety";
import { formatPurchasePrice, renderPaidConfirmation, renderPaidSaleAlert } from "./paid-purchase-email";

export type PaidPurchaseInput = {
  customerEmail?: unknown;
  customerName?: unknown;
  billingCycle?: unknown;
  amountCents?: unknown;
  offer?: unknown;
  sessionId?: unknown;
  source?: unknown;
};

export type PaidPurchaseDeps = {
  mailer: InquiryMailer | null;
  mailerlite: MailerLiteClient | null;
  alertTo: string;
};

type NormalizedPurchase = {
  customerEmail: string;
  customerName: string;
  billingCycle: PaidBillingCycle;
  cadenceLabel: "Monthly" | "Annual";
  priceDisplay: string;
  offer: string;
  sessionId: string;
  source: string;
};

function logFailure(scope: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "Error";
  let code = "";
  if (typeof error === "object" && error && "code" in error && (error as { code?: unknown }).code != null) {
    code = ` ${String((error as { code?: unknown }).code).slice(0, 40)}`;
  }
  console.error(`[paid-purchase] ${scope} failed (${name}${code})`);
}

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizePaidPurchase(
  input: PaidPurchaseInput,
): { ok: true; value: NormalizedPurchase } | { ok: false; reason: string } {
  const customerEmail = singleEmail(asTrimmedString(input.customerEmail))?.toLowerCase() ?? "";
  if (!customerEmail) {
    return { ok: false, reason: "Paid purchase fulfillment requires a valid customer email" };
  }
  const billingCycle = asTrimmedString(input.billingCycle).toLowerCase();
  if (billingCycle !== "monthly" && billingCycle !== "annual") {
    return { ok: false, reason: "Paid purchase fulfillment requires monthly or annual billingCycle" };
  }
  const amountCents = typeof input.amountCents === "number" ? input.amountCents : Number(input.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false, reason: "Paid purchase fulfillment requires a positive integer amountCents" };
  }
  const offer = asTrimmedString(input.offer) || "AI Film Academy Membership";
  return {
    ok: true,
    value: {
      customerEmail,
      customerName: asTrimmedString(input.customerName),
      billingCycle,
      cadenceLabel: billingCycle === "monthly" ? "Monthly" : "Annual",
      priceDisplay: formatPurchasePrice(amountCents),
      offer,
      sessionId: asTrimmedString(input.sessionId),
      source: asTrimmedString(input.source) || "stripe_paid_purchase",
    },
  };
}

export function paidPurchasePayloadFromCheckout(input: {
  email: string;
  customerName: string;
  billingCycle: PaidBillingCycle;
  sessionId: string;
}): PaidPurchaseInput {
  return {
    customerEmail: input.email.toLowerCase().trim(),
    customerName: input.customerName,
    billingCycle: input.billingCycle,
    amountCents: input.billingCycle === "annual" ? 79900 : 12500,
    offer: "AI Film Academy Membership",
    sessionId: input.sessionId,
    source: "stripe_website_membership",
  };
}

/** Sends the buyer confirmation, the sale alert, and the MailerLite groups. Never throws. */
export async function deliverPaidPurchase(input: PaidPurchaseInput, deps: PaidPurchaseDeps): Promise<void> {
  const normalized = normalizePaidPurchase(input);
  if (!normalized.ok) {
    console.error(`[paid-purchase] ${normalized.reason}`);
    return;
  }
  const purchase = normalized.value;

  if (!deps.mailer) {
    console.error("[paid-purchase] Mail transport is not configured.");
  } else {
    const confirmation = renderPaidConfirmation(purchase);
    try {
      await deps.mailer.sendAlert({
        to: purchase.customerEmail,
        subject: confirmation.subject,
        html: confirmation.html,
        text: confirmation.text,
      });
    } catch (error) {
      logFailure("confirmation", error);
    }

    const alertTo = singleEmail(deps.alertTo);
    if (!alertTo) {
      console.error("[paid-purchase] Sale alert skipped because the recipient is not a single email address.");
    } else {
      const alert = renderPaidSaleAlert(purchase);
      try {
        await deps.mailer.sendAlert({
          to: alertTo,
          subject: alert.subject,
          html: alert.html,
          text: alert.text,
        });
      } catch (error) {
        logFailure("sale alert", error);
      }
    }
  }

  if (!deps.mailerlite) {
    console.error("[paid-purchase] MailerLite is not configured.");
    return;
  }
  try {
    const result = await deps.mailerlite.assignPaidMembership({
      email: purchase.customerEmail,
      name: purchase.customerName,
      billingCycle: purchase.billingCycle,
    });
    if (!result.ok) {
      console.error(`[paid-purchase] MailerLite assignment failed (status ${result.status})`);
    }
  } catch (error) {
    logFailure("MailerLite", error);
  }
}
