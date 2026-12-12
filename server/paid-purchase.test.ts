import { describe, expect, it, vi } from "vitest";
import { createMailerLiteClient } from "./mailerlite";
import { createInquiryMailerWithSenders, type DeliveryMessage } from "./mailer";
import { deliverPaidPurchase, paidPurchasePayloadFromCheckout } from "./paid-purchase";

const TOKEN = "mltok_test_do_not_log";
const ALERT_TO = "brandon@aifilmacademy.com";

const CONFIRMATION_SUBJECT = "Welcome to AI Film Academy \u2014 your access is being set up";
const CONFIRMATION_HTML =
  `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.6;">` +
  `<p>Hi Ada,</p>` +
  `<p><strong>Congratulations \u2014 your AI Film Academy Membership purchase is confirmed.</strong></p>` +
  `<p>We\u2019re setting up your access to the private AI Film Academy group now. You\u2019ll receive a separate invitation email from Skool shortly so you can create or log in to your account at <a href="https://www.skool.com/aifilmacademy">skool.com/aifilmacademy</a>, where the course and community are hosted.</p>` +
  `<p>If you do not see the Skool invitation within 15 minutes, please check Spam/Promotions, then reply to this email and we\u2019ll help.</p>` +
  `<p>Welcome to AI Film Academy.</p>` +
  `<p>\u2014 Brandon<br>AI Film Academy</p></div>`;

const MONTHLY_ALERT_HTML =
  `<div style="font-family:Arial,sans-serif;color:#171717;max-width:620px;line-height:1.55;">` +
  `<h2 style="margin:0 0 16px;">NEW SALE</h2>` +
  `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:15px;">` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Offer</td><td style="padding:6px 0;">AI Film Academy Membership</td></tr>` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Billing</td><td style="padding:6px 0;">Monthly</td></tr>` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Price</td><td style="padding:6px 0;">$125.00</td></tr>` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Buyer</td><td style="padding:6px 0;">Ada Lovelace &lt;ada@example.com&gt;</td></tr>` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Source</td><td style="padding:6px 0;">stripe_website_membership</td></tr>` +
  `<tr><td style="padding:6px 16px 6px 0;font-weight:700;">Checkout session</td><td style="padding:6px 0;">cs_test_1</td></tr>` +
  `</table>` +
  `<p style="margin-top:18px;">Customer confirmation was sent. MailerLite segmentation is being updated; Skool invitation is sent by the source payment workflow.</p></div>`;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function recordingMailer(sent: DeliveryMessage[], failTo?: string) {
  return createInquiryMailerWithSenders({
    alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
    digestFrom: "Brandon P <llcexemplar@gmail.com>",
    alert: {
      async send(message) {
        if (failTo && message.to === failTo) {
          throw Object.assign(new Error("smtp down"), { code: "ECONNECTION" });
        }
        sent.push(message);
      },
    },
    llc: {
      async send() {
        throw new Error("paid purchase must use the alert mailbox");
      },
    },
  });
}

function monthlyPayload() {
  return paidPurchasePayloadFromCheckout({
    email: "Member@Example.com",
    customerName: "Test Member",
    billingCycle: "monthly",
    sessionId: "cs_test_1",
  });
}

describe("paid purchase direct delivery", () => {
  it("prices monthly at $125 and annual at $799 for the website checkout", () => {
    expect(monthlyPayload()).toMatchObject({
      customerEmail: "member@example.com",
      customerName: "Test Member",
      billingCycle: "monthly",
      amountCents: 12500,
      offer: "AI Film Academy Membership",
      sessionId: "cs_test_1",
      source: "stripe_website_membership",
    });
    expect(
      paidPurchasePayloadFromCheckout({
        email: "annual@example.com",
        customerName: "Annual Member",
        billingCycle: "annual",
        sessionId: "cs_annual",
      }).amountCents,
    ).toBe(79900);
  });

  it("sends the buyer confirmation and the sale alert, and creates a missing MailerLite subscriber", async () => {
    const sent: DeliveryMessage[] = [];
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: init?.body ? String(init.body) : undefined,
      });
      if ((init?.method ?? "GET") === "GET") return jsonResponse(404, { message: "Not found" });
      return jsonResponse(201, { data: { id: "sub_new" } });
    }) as typeof fetch;
    const mailerlite = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });

    await deliverPaidPurchase(
      {
        ...monthlyPayload(),
        customerEmail: "Ada@Example.com",
        customerName: "Ada Lovelace",
      },
      {
        mailer: recordingMailer(sent),
        mailerlite,
        alertTo: ALERT_TO,
      },
    );

    expect(sent.map((message) => message.to)).toEqual(["ada@example.com", ALERT_TO]);
    expect(sent[0]).toMatchObject({
      from: "AI Film Academy <brandon@aifilmacademy.com>",
      subject: CONFIRMATION_SUBJECT,
      html: CONFIRMATION_HTML,
    });
    expect(sent[0]?.text).toContain("Congratulations \u2014 your AI Film Academy Membership purchase is confirmed.");
    expect(sent[0]?.text).toContain("https://www.skool.com/aifilmacademy");
    expect(sent[0]?.replyTo).toBeUndefined();
    expect(sent[1]).toMatchObject({
      subject: "NEW SALE Monthly \u2014 $125.00 \u2014 AI Film Academy Membership",
      html: MONTHLY_ALERT_HTML,
    });
    expect(JSON.parse(calls[1]?.body ?? "")).toMatchObject({
      email: "ada@example.com",
      groups: ["185625768307459389", "185625754563774181"],
      status: "active",
    });
  });

  it("sends the annual sale alert and does not re-subscribe an unsubscribed buyer", async () => {
    const sent: DeliveryMessage[] = [];
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${String(input)}`);
      return jsonResponse(200, { data: { id: "sub_u", status: "unsubscribed" } });
    }) as typeof fetch;
    const mailerlite = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });

    await deliverPaidPurchase(
      {
        customerEmail: "Buyer@Example.com",
        customerName: "",
        billingCycle: "annual",
        amountCents: 79900,
        offer: "AI Film Academy Membership",
        sessionId: "",
        source: "stripe_website_membership",
      },
      { mailer: recordingMailer(sent), mailerlite, alertTo: ALERT_TO },
    );

    expect(sent[1]?.subject).toBe("NEW SALE Annual \u2014 $799.00 \u2014 AI Film Academy Membership");
    expect(sent[1]?.html).toContain("Name not provided &lt;buyer@example.com&gt;");
    expect(sent[1]?.html).toContain(">Not supplied<");
    expect(sent[1]?.html).toContain(">Annual<");
    expect(calls).toEqual(["GET https://connect.mailerlite.com/api/subscribers/buyer%40example.com"]);
  });

  it("escapes buyer and offer fields in both emails", async () => {
    const sent: DeliveryMessage[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") return jsonResponse(201, { data: { id: "sub_new" } });
      return jsonResponse(404, {});
    }) as typeof fetch;
    const mailerlite = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    await deliverPaidPurchase(
      {
        customerEmail: "ada@example.com",
        customerName: "<b>Ada</b> Lovelace",
        billingCycle: "monthly",
        amountCents: 12500,
        offer: `Membership <script>alert(1)</script> & "quoted"`,
        sessionId: "cs_1",
        source: "stripe_paid_purchase",
      },
      { mailer: recordingMailer(sent), mailerlite, alertTo: ALERT_TO },
    );
    const html = sent.map((message) => message.html).join("\n");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;Ada&lt;/b&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;quoted&quot;");
    expect(sent[1]?.subject).not.toMatch(/[\r\n]/);
  });

  it("strips header breaks out of the sale subject", async () => {
    const sent: DeliveryMessage[] = [];
    const fetchImpl = (async () => jsonResponse(200, { data: { id: "sub_a", status: "active" } })) as typeof fetch;
    const mailerlite = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    await deliverPaidPurchase(
      {
        customerEmail: "ada@example.com",
        customerName: "Ada",
        billingCycle: "monthly",
        amountCents: 12500,
        offer: "Membership\r\nBcc: evil@example.com",
        sessionId: "cs_1",
        source: "stripe_paid_purchase",
      },
      { mailer: recordingMailer(sent), mailerlite, alertTo: ALERT_TO },
    );
    expect(sent[1]?.subject).toBe("NEW SALE Monthly \u2014 $125.00 \u2014 Membership Bcc: evil@example.com");
    expect(sent[1]?.subject).not.toMatch(/[\r\n]/);
  });

  it("logs a confirmation failure and still sends the sale alert and updates MailerLite", async () => {
    const sent: DeliveryMessage[] = [];
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${String(input)}`);
      if ((init?.method ?? "GET") === "GET") return jsonResponse(404, {});
      return jsonResponse(201, { data: { id: "sub_new" } });
    }) as typeof fetch;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      deliverPaidPurchase(monthlyPayload(), {
        mailer: recordingMailer(sent, "member@example.com"),
        mailerlite: createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl }),
        alertTo: ALERT_TO,
      }),
    ).resolves.toBeUndefined();
    expect(sent.map((message) => message.to)).toEqual([ALERT_TO]);
    expect(calls.some((call) => call.startsWith("POST https://connect.mailerlite.com/api/subscribers"))).toBe(true);
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("confirmation failed");
    expect(logged).toContain("ECONNECTION");
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("member@example.com");
    error.mockRestore();
  });

  it("logs a MailerLite failure without throwing and still sends both emails", async () => {
    const sent: DeliveryMessage[] = [];
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return jsonResponse(503, { message: TOKEN });
    }) as typeof fetch;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      deliverPaidPurchase(monthlyPayload(), {
        mailer: recordingMailer(sent),
        mailerlite: createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl }),
        alertTo: ALERT_TO,
      }),
    ).resolves.toBeUndefined();
    expect(sent).toHaveLength(2);
    expect(urls).toEqual(["https://connect.mailerlite.com/api/subscribers/member%40example.com"]);
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("MailerLite assignment failed (status 503)");
    expect(logged).not.toContain(TOKEN);
    error.mockRestore();
  });

  it("logs a missing mail transport and still updates MailerLite", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init?.method ?? "GET");
      return jsonResponse(200, { data: { id: "sub_a", status: "active" } });
    }) as typeof fetch;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await deliverPaidPurchase(monthlyPayload(), {
      mailer: null,
      mailerlite: createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl }),
      alertTo: ALERT_TO,
    });
    expect(calls).toEqual(["GET", "POST", "POST"]);
    expect(error.mock.calls.flat().join(" ")).toContain("Mail transport is not configured.");
    error.mockRestore();
  });

  it("refuses an invalid email, billing cycle, or amount without sending", async () => {
    const sent: DeliveryMessage[] = [];
    let fetches = 0;
    const fetchImpl = (async () => {
      fetches += 1;
      return jsonResponse(200, { data: { id: "sub_a", status: "active" } });
    }) as typeof fetch;
    const mailerlite = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const mailer = recordingMailer(sent);
    await deliverPaidPurchase(
      { ...monthlyPayload(), customerEmail: "not-an-email" },
      { mailer, mailerlite, alertTo: ALERT_TO },
    );
    await deliverPaidPurchase(
      { ...monthlyPayload(), billingCycle: "weekly" },
      { mailer, mailerlite, alertTo: ALERT_TO },
    );
    await deliverPaidPurchase(
      { ...monthlyPayload(), amountCents: 0 },
      { mailer, mailerlite, alertTo: ALERT_TO },
    );
    expect(sent).toEqual([]);
    expect(fetches).toBe(0);
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("valid customer email");
    expect(logged).toContain("billingCycle");
    expect(logged).toContain("amountCents");
    expect(logged).not.toContain("member@example.com");
    error.mockRestore();
  });
});
