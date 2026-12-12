import { escapeHtml, headerSafe, singleEmail } from "./mail-safety";

export const INQUIRY_AUTOREPLY_SUBJECT = "AI Film Academy: Your Inquiry Is In \u2014 What Happens Next";
export const ALERT_REPLY_TO = "brandon@aifilmacademy.com";
export const SHADOW_SUBJECT_PREFIX = "[SHADOW] ";

const ALERT_FIELD_LABELS: Record<string, string> = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  company: "Company or organization",
  projectType: "What they want to make or host",
  runtime: "Estimated runtime",
  budget: "Budget",
  timeline: "Timeline",
  references: "Reference links",
  message: "Message",
  delivery: "Delivery format",
  location: "City and state",
  topic: "Topic",
};

const PRODUCTION_AUTOREPLY_SUBJECT = "AI Film Academy: Your Production Inquiry Is In \u2014 What Happens Next";
const EVENT_AUTOREPLY_SUBJECT = "AI Film Academy: Your Event Inquiry Is In \u2014 What Happens Next";
const PRODUCTION_LEAD = "Thanks for reaching out to AI Film Academy Productions. We received your brief and will get back to you within 24 hours.";
const EVENT_LEAD = "Thanks for reaching out about AI Film Academy Events. We received your inquiry and will get back to you within 24 hours.";
const GENERIC_LEAD = "Thanks for reaching out to AI Film Academy. We received your inquiry and will be in touch soon.";
const MATERIALS_REPLY = "If you have a one-pager, pitch deck, or useful references, you can reply directly to this email.";
const GENERIC_REPLY = "If there is anything else we should know, you can reply directly to this email.";
const DIGEST_CATEGORIES = ["Production inquiry", "Events inquiry", "Contact inquiry", "Free training"] as const;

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

function alertFieldLabel(key: string): string {
  return ALERT_FIELD_LABELS[key] ?? humanizeFieldKey(key);
}

function autoreplyCopy(formType: string): { subject: string; lead: string; reply: string } {
  const normalized = formType.toLowerCase();
  const isProduction = normalized.includes("production");
  const isEvent =
    normalized.includes("event") ||
    normalized.includes("workshop") ||
    normalized.includes("genjam") ||
    normalized.includes("keynote");
  if (isProduction) {
    return { subject: PRODUCTION_AUTOREPLY_SUBJECT, lead: PRODUCTION_LEAD, reply: MATERIALS_REPLY };
  }
  if (isEvent) {
    return { subject: EVENT_AUTOREPLY_SUBJECT, lead: EVENT_LEAD, reply: MATERIALS_REPLY };
  }
  return { subject: INQUIRY_AUTOREPLY_SUBJECT, lead: GENERIC_LEAD, reply: GENERIC_REPLY };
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
  const entries = Object.entries(input.fields).filter(([key, value]) => {
    if (key === "formType" || key === "fields") return false;
    return value.trim() !== "";
  });
  const rows = entries.map(([key, value]) => alertRow(alertFieldLabel(key), value, false));
  rows.push(alertRow("Form", input.formType, true));
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;"><h2 style="margin:0 0 16px;font-size:22px;">New AIFA Website Inquiry</h2>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:16px;line-height:1.45;">` +
    `${rows.join("")}</table></div>`;
  const textLines = ["New AIFA Website Inquiry"];
  for (const [key, value] of entries) {
    textLines.push(`${alertFieldLabel(key)}\t${value}\t`);
  }
  textLines.push(`Form\t${input.formType}`);
  const email = headerSafe(input.fields.email ?? "") || "New inquiry";
  return {
    subject: `AIFA ${headerSafe(input.formType)}: ${email}`,
    html,
    text: textLines.join("\n"),
  };
}

export function renderInquiryAutoreply(input: { name: string; formType?: string }): RenderedAutoreply {
  const greeting = inquiryFirstName(input.name);
  const copy = autoreplyCopy(input.formType ?? "");
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.55;">` +
    `<p>Hi ${escapeHtml(greeting)},</p>` +
    `<p>${copy.lead}</p>` +
    `<p>${copy.reply}</p>` +
    `<p style="margin-top:24px;">\u2014 AI Film Academy</p></div>`;
  const text = [`Hi ${greeting},`, copy.lead, copy.reply, "\u2014 AI Film Academy"].join("\n");
  return {
    subject: copy.subject,
    html,
    text,
    replyTo: ALERT_REPLY_TO,
  };
}

function digestDetails(fields: Record<string, string>): string {
  const projectType = fields.projectType?.trim() ?? "";
  const budget = fields.budget?.trim() ?? "";
  const phone = fields.phone?.trim() ?? "";
  const joined = [projectType, budget, phone ? `Phone: ${phone}` : ""].filter(Boolean).join(" \u00b7 ");
  return joined || "\u2014";
}

function digestCategorySummary(inquiries: DigestInquiry[]): string {
  return DIGEST_CATEGORIES
    .map((category) => {
      const count = inquiries.filter((inquiry) => inquiry.formType === category).length;
      if (count < 1) return "";
      return `${category.replace(" inquiry", "")}: ${count}`;
    })
    .filter(Boolean)
    .join(" \u00b7 ");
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
 * Details joins project type, budget, and phone. The category line lists Production, Events, Contact,
 * and Free training when each exact form type has at least one inquiry.
 */
export function renderInquiryDigest(inquiries: DigestInquiry[]): RenderedMail {
  const count = inquiries.length;
  const noun = count === 1 ? "inquiry" : "inquiries";
  const intro = `${count} valid website ${noun} since the last digest.`;
  const summary = digestCategorySummary(inquiries);
  const summaryHtml = summary ? `<br>${escapeHtml(summary)}` : "";
  const bodyRows = inquiries
    .map((inquiry) => {
      const submitted = formatPacificSubmitted(new Date(inquiry.createdAt));
      const details = digestDetails(inquiry.fields);
      return (
        `<tr><td style="${DIGEST_CELL}">${escapeHtml(inquiry.formType)}</td>` +
        `<td style="${DIGEST_CELL}">${leadHtml(inquiry.fields)}</td>` +
        `<td style="${DIGEST_CELL}">${escapeHtml(details)}</td>` +
        `<td style="${DIGEST_CELL}">${escapeHtml(submitted)}</td></tr>`
      );
    })
    .join("");
  const html =
    `<div style="font-family:Arial,sans-serif;color:#171717;max-width:860px;">` +
    `<h2 style="margin:0 0 10px;">AIFA Daily Inquiry Digest</h2>` +
    `<p style="font-size:16px;line-height:1.5;margin:0 0 18px;"><strong>${count}</strong> valid website ${noun} since the last digest.${summaryHtml}</p>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;">` +
    `<thead><tr>` +
    `<th align="left" style="${DIGEST_HEAD}">Form</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Lead</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Details</th>` +
    `<th align="left" style="${DIGEST_HEAD}">Submitted</th>` +
    `</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  const textLines = ["AIFA Daily Inquiry Digest", summary ? `${intro}\n${summary}` : intro];
  textLines.push("Form\tLead\tDetails\tSubmitted");
  for (const inquiry of inquiries) {
    const name = inquiry.fields.name?.trim() || "Unknown";
    const email = inquiry.fields.email?.trim() ?? "";
    const lead = email ? `${name}\n${email}` : name;
    textLines.push(
      `${inquiry.formType}\t${lead}\t${digestDetails(inquiry.fields)}\t${formatPacificSubmitted(new Date(inquiry.createdAt))}`,
    );
  }
  return {
    subject: `AIFA Daily Inquiry Digest \u2014 ${count} new`,
    html,
    text: textLines.join("\n"),
  };
}
