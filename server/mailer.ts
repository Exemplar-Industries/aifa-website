import nodemailer from "nodemailer";
import { headerSafe, singleEmail } from "./mail-safety";

export type OutboundMail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

export type DeliveryMessage = OutboundMail & {
  from: string;
};

export type MailSender = {
  send(message: DeliveryMessage): Promise<void>;
};

export type InquiryMailer = {
  sendAlert(mail: OutboundMail): Promise<void>;
  sendDigest(mail: OutboundMail): Promise<void>;
};

const SMTP_TIMEOUT_MS = 10_000;

let cachedMailer: { key: string; mailer: InquiryMailer } | null = null;

export function createGmailSender(user: string, pass: string): MailSender {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
  return {
    async send(message) {
      await transport.sendMail(message);
    },
  };
}

function deliver(sender: MailSender, from: string, mail: OutboundMail): Promise<void> {
  const to = singleEmail(mail.to);
  if (!to) {
    return Promise.reject(new Error("Refusing to send mail: recipient is not a single email address."));
  }
  const message: DeliveryMessage = {
    from,
    to,
    subject: headerSafe(mail.subject) || "AIFA inquiry",
    html: mail.html,
    text: mail.text,
  };
  const replyTo = singleEmail(mail.replyTo);
  if (replyTo) message.replyTo = replyTo;
  return sender.send(message);
}

export function createInquiryMailerWithSenders(input: {
  alert: MailSender;
  llc: MailSender;
  alertFrom: string;
  digestFrom: string;
}): InquiryMailer {
  return {
    sendAlert: (mail) => deliver(input.alert, input.alertFrom, mail),
    sendDigest: (mail) => deliver(input.llc, input.digestFrom, mail),
  };
}

export function createInquiryMailer(env: NodeJS.ProcessEnv): InquiryMailer | null {
  const alertUser = singleEmail(env.AIFA_MAIL_ALERT_USER);
  const alertPass = env.AIFA_MAIL_ALERT_PASSWORD?.trim() ?? "";
  const llcUser = singleEmail(env.AIFA_MAIL_LLC_USER);
  const llcPass = env.AIFA_MAIL_LLC_PASSWORD?.trim() ?? "";
  if (!alertUser || !alertPass || !llcUser || !llcPass) return null;
  const key = `${alertUser}\0${alertPass}\0${llcUser}\0${llcPass}`;
  if (cachedMailer?.key === key) return cachedMailer.mailer;
  const mailer = createInquiryMailerWithSenders({
    alert: createGmailSender(alertUser, alertPass),
    llc: createGmailSender(llcUser, llcPass),
    alertFrom: `AI Film Academy <${alertUser}>`,
    digestFrom: `Brandon P <${llcUser}>`,
  });
  cachedMailer = { key, mailer };
  return mailer;
}
