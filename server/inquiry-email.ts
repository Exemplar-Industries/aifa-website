import { escapeHtml, headerSafe, singleEmail } from "./mail-safety";

export const INQUIRY_AUTOREPLY_SUBJECT = "AI Film Academy: Your Inquiry Is In \u2014 What Happens Next";
export const ALERT_REPLY_TO = "brandon@aifilmacademy.com";
export const SHADOW_SUBJECT_PREFIX = "[SHADOW] ";

const ALERT_LABEL = "padding:9px 18px 9px 0;font-weight:700;vertical-align:top;border-bottom:1px solid #e7e7e7;white-space:nowrap;";
const ALERT_VALUE = "padding:9px 0;vertical-align:top;border-bottom:1px solid #e7e7e7;white-space:pre-wrap;";
const ALERT_LABEL_LAST = "padding:9px 18px 9px 0;font-weight:700;vertical-align:top;white-space:nowrap;";
const ALERT_VALUE_LAST = "padding:9px 0;vertical-align:top;";
const DIGEST_CELL = "padding:9px 12px;border-bottom:1px solid #e7e7e7;";
const DIGEST_HEAD = "padding:9px 12px;border-bottom:2px solid #171717;";

export type RenderedMail = {
  subject: string;
  html: string;
  text: string;
};

export type RenderedAutoreply = RenderedMail & {
  replyTo: string;
};

export type DigestInquiry = {
  formType: string;
  fields: Record<string, string>;
  createdAt: string;
};

function humanizeFieldKey(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function inquiryFirstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  const cleaned = first.replace(/[\r\n\u0000]/g, "");
  return cleaned || "there";
}

export function formatPacificSubmitted(when: Date): string {
  if (Number.isNaN(when.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(when)
    .replace(/[\u202f\u00a0]/g, " ");
}

function alertRow(label: string, value: string, last: boolean): string {
  const labelStyle = last ? ALERT_LABEL_LAST : ALERT_LABEL;
  const valueStyle = last ? ALERT_VALUE_LAST : ALERT_VALUE;
  return `<tr><td style="${labelStyle}">${escapeHtml(label)}</td><td style="${valueStyle}">${escapeHtml(value)}</td></tr>`;
}

export function renderInquiryAlert(input: { formType: string; fields: Record<string, string> }): RenderedMail {
  const entries = Object.entries(input.fields);
  const rows = entries.map(([key, value]) => alertRow(humanizeFieldKey(key), value, false));
  rows.push(alertRow("Form", input.formType, true));
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;"><h2 style="margin:0 0 16px;font-size:22px;">New AIFA Website Inquiry</h2>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:16px;line-height:1.45;">` +
    `${rows.join("")}</table></div>`;
  const textLines = ["New AIFA Website Inquiry"];
  for (const [key, value] of entries) {
    textLines.push(`${humanizeFieldKey(key)}\t${value}\t`);
  }
  textLines.push(`Form\t${input.formType}`);
  const email = headerSafe(input.fields.email ?? "") || "New inquiry";
  return {
    subject: `AIFA ${headerSafe(input.formType)}: ${email}`,
    html,
    text: textLines.join("\n"),
  };
}

export function renderInquiryAutoreply(input: { name: string }): RenderedAutoreply {
  const greeting = inquiryFirstName(input.name);
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.55;">` +
    `<p>Hi ${escapeHtml(greeting)},</p>` +
    `<p>Thanks for reaching out to AI Film Academy. We received your inquiry and will be in touch soon.</p>` +
    `<p>If there is anything else we should know, you can reply directly to this email.</p>` +
    `<p style="margin-top:24px;">\u2014 AI Film Academy</p></div>`;
  const text = [
    `Hi ${greeting},`,
    "Thanks for reaching out to AI Film Academy. We received your inquiry and will be in touch soon.",
    "If there is anything else we should know, you can reply directly to this email.",
    "\u2014 AI Film Academy",
  ].join("\n");
  return {
    subject: INQUIRY_AUTOREPLY_SUBJECT,
    html,
    text,
    replyTo: ALERT_REPLY_TO,
  };
}

function formSummaries(inquiries: DigestInquiry[]): Array<{ formType: string; count: number }> {
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const inquiry of inquiries) {
    if (!counts.has(inquiry.formType)) order.push(inquiry.formType);
    counts.set(inquiry.formType, (counts.get(inquiry.formType) ?? 0) + 1);
  }
  return order
    .filter((formType) => (counts.get(formType) ?? 0) > 1)
    .map((formType) => ({ formType, count: counts.get(formType) ?? 0 }));
}

function leadHtml(fields: Record<string, string>): string {
  const name = fields.name?.trim() ?? "";
  const email = fields.email?.trim() ?? "";
  if (!name) return "Unknown";
  const safeName = escapeHtml(name);
  if (!singleEmail(email)) return `<strong>${safeName}</strong>`;
  const safeEmail = escapeHtml(email);
  return `<strong>${safeName}</strong><br><a href="mailto:${safeEmail}">${safeEmail}</a>`;
}

/**
 * Details is an em dash. Every captured digest, including inquiries that had a topic and a message, rendered it that way.
 * A form type that appears more than once gets a "<form type>: <count>" line (the captured example was "Contact: 2").
 */
export function renderInquiryDigest(inquiries: DigestInquiry[]): RenderedMail {
  const count = inquiries.length;
  const noun = count === 1 ? "inquiry" : "inquiries";
  const intro = `${count} valid website ${noun} since the last digest.`;
  const summaries = formSummaries(inquiries);
  const summaryHtml = summaries
    .map(
      (summary) =>
        `<p style="font-size:16px;line-height:1.5;margin:0 0 12px;">${escapeHtml(summary.formType)}: ${summary.count}</p>`,
    )
    .join("");
  const bodyRows = inquiries
    .map((inquiry) => {
      const submitted = formatPacificSubmitted(new Date(inquiry.createdAt));
      return (
        `<tr><td style="${DIGEST_CELL}">${escapeHtml(inquiry.formType)}</td>` +
        `<td style="${DIGEST_CELL}">${leadHtml(inquiry.fields)}</td>` +
        `<td style="${DIGEST_CELL}">\u2014</td>` +
        `<td style="${DIGEST_CELL}">${escapeHtml(submitted)}</td></tr>`
      );
    })
    .join("");
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:860px;">` +
    `<h2 style="margin:0 0 10px;">AIFA Daily Inquiry Digest</h2>` +
    `<p style="font-size:16px;line-height:1.5;margin:0 0 18px;"><strong>${count}</strong> valid website ${noun} since the last digest.</p>` +
    summaryHtml +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;">` +
    `<thead><tr>` +
    `<th align="left" style="${DIGEST_HEAD}">Form</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Lead</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Details</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Submitted</th>` +
    `</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  const textLines = ["AIFA Daily Inquiry Digest", intro];
  for (const summary of summaries) textLines.push(`${summary.formType}: ${summary.count}`);
  textLines.push("Form\tLead\tDetails\tSubmitted");
  for (const inquiry of inquiries) {
    const name = inquiry.fields.name?.trim() || "Unknown";
    const email = inquiry.fields.email?.trim() ?? "";
    const lead = email ? `${name}\n${email}` : name;
    textLines.push(`${inquiry.formType}\t${lead}\t\u2014\t${formatPacificSubmitted(new Date(inquiry.createdAt))}`);
  }
  return {
    subject: `AIFA Daily Inquiry Digest \u2014 ${count} new`,
    html,
    text: textLines.join("\n"),
  };
}
