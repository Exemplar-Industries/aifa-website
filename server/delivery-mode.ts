import { singleEmail } from "./mail-safety";

export type InquiryDeliveryMode = "n8n" | "shadow" | "direct";
export type FreeTrainingDeliveryMode = "n8n" | "both" | "direct";
export type PaidPurchaseDeliveryMode = "n8n" | "direct";

export const DEFAULT_ALERT_TO = "brandon@aifilmacademy.com";
export const DEFAULT_DIGEST_TO = "brandon@aifilmacademy.com";

/** Unknown or empty values stay on n8n so a typo cannot start sending mail. */
export function inquiryDeliveryMode(env: NodeJS.ProcessEnv): InquiryDeliveryMode {
  const raw = env.AIFA_INQUIRY_DELIVERY_MODE?.trim().toLowerCase() ?? "";
  if (raw === "direct") return "direct";
  if (raw === "shadow") return "shadow";
  return "n8n";
}

/**
 * Free-training parallel mode is `both`. `dual` and `shadow` are aliases:
 * there is no separate lead email on this path, and n8n still decides the response.
 */
export function freeTrainingDeliveryMode(env: NodeJS.ProcessEnv): FreeTrainingDeliveryMode {
  const raw = env.AIFA_FREE_TRAINING_DELIVERY_MODE?.trim().toLowerCase() ?? "";
  if (raw === "direct") return "direct";
  if (raw === "both" || raw === "dual" || raw === "shadow") return "both";
  return "n8n";
}

/** Unknown or empty values stay on n8n so a typo cannot send sale mail from this app. */
export function paidPurchaseDeliveryMode(env: NodeJS.ProcessEnv): PaidPurchaseDeliveryMode {
  const raw = env.AIFA_PAID_PURCHASE_DELIVERY_MODE?.trim().toLowerCase() ?? "";
  if (raw === "direct") return "direct";
  return "n8n";
}

export function alertRecipient(env: NodeJS.ProcessEnv): string {
  return singleEmail(env.AIFA_INQUIRY_ALERT_TO) ?? DEFAULT_ALERT_TO;
}

export function digestRecipient(env: NodeJS.ProcessEnv): string {
  return singleEmail(env.AIFA_DIGEST_TO) ?? DEFAULT_DIGEST_TO;
}

/** Internal inbox for shadow copies. Never defaults to a lead, and never falls back to the alert recipient. */
export function shadowInbox(env: NodeJS.ProcessEnv): string | null {
  return singleEmail(env.AIFA_SHADOW_TO);
}
