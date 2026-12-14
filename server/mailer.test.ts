import { afterEach, describe, expect, it, vi } from "vitest";
import nodemailer from "nodemailer";
import { createInquiryMailer, createInquiryMailerWithSenders, type DeliveryMessage } from "./mailer";

describe("inquiry mailer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not build a transport when either mailbox password is missing", () => {
    const createTransport = vi.spyOn(nodemailer, "createTransport");
    expect(
      createInquiryMailer({
        AIFA_MAIL_ALERT_USER: "brandon@aifilmacademy.com",
        AIFA_MAIL_LLC_USER: "llcexemplar@gmail.com",
      }),
    ).toBeNull();
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("opens two Gmail SSL transports and keeps the passwords out of the log", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const createTransport = vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: vi.fn(),
    });
    const mailer = createInquiryMailer({
      AIFA_MAIL_ALERT_USER: "brandon@aifilmacademy.com",
      AIFA_MAIL_ALERT_PASSWORD: "test-mail-pass",
      AIFA_MAIL_LLC_USER: "llcexemplar@gmail.com",
      AIFA_MAIL_LLC_PASSWORD: "test-llc-pass",
    });
    expect(mailer).not.toBeNull();
    expect(createTransport).toHaveBeenCalledTimes(2);
    expect(createTransport.mock.calls[0]?.[0]).toMatchObject({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: "brandon@aifilmacademy.com", pass: "test-mail-pass" },
    });
    expect(createTransport.mock.calls[1]?.[0]).toMatchObject({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: "llcexemplar@gmail.com", pass: "test-llc-pass" },
    });
    expect(error.mock.calls.flat().join(" ")).not.toContain("test-mail-pass");
    expect(error.mock.calls.flat().join(" ")).not.toContain("test-llc-pass");
  });

  it("refuses a recipient that tries to inject another header", async () => {
    const sent: DeliveryMessage[] = [];
    const mailer = createInquiryMailerWithSenders({
      alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
      digestFrom: "Brandon P <llcexemplar@gmail.com>",
      alert: { async send(message) { sent.push(message); } },
      llc: { async send(message) { sent.push(message); } },
    });
    await expect(
      mailer.sendAlert({
        to: "brandon@aifilmacademy.com\r\nBcc: evil@example.com",
        subject: "Hello\r\nBcc: evil@example.com",
        html: "<p>Hi</p>",
        text: "Hi",
        replyTo: "brandon@aifilmacademy.com\r\nBcc: evil@example.com",
      }),
    ).rejects.toThrow(/single email address/);
    expect(sent).toEqual([]);

    await mailer.sendDigest({
      to: "brandon@aifilmacademy.com",
      subject: "Digest\r\nBcc: evil@example.com",
      html: "<p>Digest</p>",
      text: "Digest",
    });
    expect(sent).toEqual([
      {
        from: "Brandon P <llcexemplar@gmail.com>",
        to: "brandon@aifilmacademy.com",
        subject: "Digest Bcc: evil@example.com",
        html: "<p>Digest</p>",
        text: "Digest",
      },
    ]);
    expect(sent[0]?.subject).not.toMatch(/[\r\n]/);
  });

  it("builds the Gmail SMTP config and sends alert, auto-reply, and digest through jsonTransport", async () => {
    const realCreateTransport = nodemailer.createTransport.bind(nodemailer);
    const seen: unknown[] = [];
    const sent: Array<Record<string, unknown>> = [];
    vi.spyOn(nodemailer, "createTransport").mockImplementation((options) => {
      seen.push(structuredClone(options));
      const transport = realCreateTransport({ jsonTransport: true });
      const sendMail = transport.sendMail.bind(transport);
      transport.sendMail = async (message) => {
        const info = await sendMail(message);
        const raw = typeof info.message === "string" ? info.message : String(info.message);
        sent.push(JSON.parse(raw) as Record<string, unknown>);
        return info;
      };
      return transport;
    });

    const mailer = createInquiryMailer({
      AIFA_MAIL_ALERT_USER: "brandon@aifilmacademy.com",
      AIFA_MAIL_ALERT_PASSWORD: "alert-shape-pass",
      AIFA_MAIL_LLC_USER: "llcexemplar@gmail.com",
      AIFA_MAIL_LLC_PASSWORD: "digest-shape-pass",
    });
    expect(mailer).not.toBeNull();

    await mailer!.sendAlert({
      to: "brandon@aifilmacademy.com",
      subject: "Inquiry alert",
      html: "<p>Alert</p>",
      text: "Alert",
    });
    await mailer!.sendAlert({
      to: "lead@example.com",
      subject: "Inquiry auto-reply",
      html: "<p>Auto-reply</p>",
      text: "Auto-reply",
      replyTo: "brandon@aifilmacademy.com",
    });
    await mailer!.sendDigest({
      to: "brandon@aifilmacademy.com",
      subject: "Inquiry digest",
      html: "<p>Digest</p>",
      text: "Digest",
    });

    expect(seen).toEqual([
      {
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "brandon@aifilmacademy.com", pass: "alert-shape-pass" },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      },
      {
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "llcexemplar@gmail.com", pass: "digest-shape-pass" },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      },
    ]);
    expect(
      sent.map((message) => ({
        from: message.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        replyTo: message.replyTo,
      })),
    ).toEqual([
      {
        from: { address: "brandon@aifilmacademy.com", name: "AI Film Academy" },
        to: [{ address: "brandon@aifilmacademy.com", name: "" }],
        subject: "Inquiry alert",
        html: "<p>Alert</p>",
        replyTo: undefined,
      },
      {
        from: { address: "brandon@aifilmacademy.com", name: "AI Film Academy" },
        to: [{ address: "lead@example.com", name: "" }],
        subject: "Inquiry auto-reply",
        html: "<p>Auto-reply</p>",
        replyTo: [{ address: "brandon@aifilmacademy.com", name: "" }],
      },
      {
        from: { address: "llcexemplar@gmail.com", name: "Brandon P" },
        to: [{ address: "brandon@aifilmacademy.com", name: "" }],
        subject: "Inquiry digest",
        html: "<p>Digest</p>",
        replyTo: undefined,
      },
    ]);
    expect(JSON.stringify(sent)).not.toContain("alert-shape-pass");
    expect(JSON.stringify(sent)).not.toContain("digest-shape-pass");
  });
});
