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
});
