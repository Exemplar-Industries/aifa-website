import { inquiryFirstName, type RenderedMail } from "./inquiry-email";
import { escapeHtml, headerSafe } from "./mail-safety";

export const PAID_CONFIRMATION_SUBJECT = "Welcome to AI Film Academy \u2014 your access is being set up";

const SALE_LABEL = "padding:6px 16px 6px 0;font-weight:700;";
const SALE_VALUE = "padding:6px 0;";

export function formatPurchasePrice(amountCents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountCents / 100);
}

function saleRow(label: string, value: string): string {
  return `<tr><td style="${SALE_LABEL}">${label}</td><td style="${SALE_VALUE}">${value}</td></tr>`;
}

export function renderPaidConfirmation(input: { customerName: string; offer: string }): RenderedMail {
  const firstName = inquiryFirstName(input.customerName);
  const safeOffer = escapeHtml(input.offer);
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.6;">` +
    `<p>Hi ${escapeHtml(firstName)},</p>` +
    `<p><strong>Congratulations \u2014 your ${safeOffer} purchase is confirmed.</strong></p>` +
    `<p>We\u2019re setting up your access to the private AI Film Academy group now. You\u2019ll receive a separate invitation email from Skool shortly so you can create or log in to your account at <a href="https://www.skool.com/aifilmacademy">skool.com/aifilmacademy</a>, where the course and community are hosted.</p>` +
    `<p>If you do not see the Skool invitation within 15 minutes, please check Spam/Promotions, then reply to this email and we\u2019ll help.</p>` +
    `<p>Welcome to AI Film Academy.</p>` +
    `<p>\u2014 Brandon<br>AI Film Academy</p></div>`;
  const text = [
    `Hi ${firstName},`,
    `Congratulations \u2014 your ${input.offer} purchase is confirmed.`,
    "We\u2019re setting up your access to the private AI Film Academy group now. You\u2019ll receive a separate invitation email from Skool shortly so you can create or log in to your account at https://www.skool.com/aifilmacademy, where the course and community are hosted.",
    "If you do not see the Skool invitation within 15 minutes, please check Spam/Promotions, then reply to this email and we\u2019ll help.",
    "Welcome to AI Film Academy.",
    "\u2014 Brandon",
    "AI Film Academy",
  ].join("\n");
  return { subject: PAID_CONFIRMATION_SUBJECT, html, text };
}

export function renderPaidSaleAlert(input: {
  offer: string;
  cadenceLabel: string;
  priceDisplay: string;
  customerName: string;
  customerEmail: string;
  source: string;
  sessionId: string;
}): RenderedMail {
  const buyerName = input.customerName.trim() || "Name not provided";
  const session = input.sessionId.trim() || "Not supplied";
  const buyer = `${escapeHtml(buyerName)} &lt;${escapeHtml(input.customerEmail)}&gt;`;
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.55;">` +
    `<h2 style="margin:0 0 16px;">NEW SALE</h2>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:15px;">` +
    saleRow("Offer", escapeHtml(input.offer)) +
    saleRow("Billing", escapeHtml(input.cadenceLabel)) +
    saleRow("Price", escapeHtml(input.priceDisplay)) +
    saleRow("Buyer", buyer) +
    saleRow("Source", escapeHtml(input.source)) +
    saleRow("Checkout session", escapeHtml(session)) +
    `</table>` +
    `<p style="margin-top:18px;">Customer confirmation was sent. MailerLite segmentation is being updated; Skool invitation is sent by the source payment workflow.</p></div>`;
  const text = [
    "NEW SALE",
    `Offer\t${input.offer}`,
    `Billing\t${input.cadenceLabel}`,
    `Price\t${input.priceDisplay}`,
    `Buyer\t${buyerName} <${input.customerEmail}>`,
    `Source\t${input.source}`,
    `Checkout session\t${session}`,
    "Customer confirmation was sent. MailerLite segmentation is being updated; Skool invitation is sent by the source payment workflow.",
  ].join("\n");
  return {
    subject: headerSafe(`NEW SALE ${input.cadenceLabel} \u2014 ${input.priceDisplay} \u2014 ${input.offer}`),
    html,
    text,
  };
}
