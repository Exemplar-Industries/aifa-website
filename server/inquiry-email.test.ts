import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  formatPacificSubmitted,
  inquiryFirstName,
  renderInquiryAlert,
  renderInquiryAutoreply,
  renderInquiryDigest,
} from "./inquiry-email";

function fixture(name: string): string {
  return fs.readFileSync(path.resolve("server/fixtures", name), "utf8");
}

describe("inquiry email templates", () => {
  it("matches the captured inquiry alert", () => {
    const input = JSON.parse(fixture("inquiry-alert.fields.json")) as {
      formType: string;
      fields: Record<string, string>;
    };
    const rendered = renderInquiryAlert(input);
    expect(rendered.subject).toBe("AIFA Author animation or consulting inquiry: ada@example.com");
    expect(rendered.html).toBe(fixture("inquiry-alert.html"));
    expect(rendered.text).toContain("Name\tAda Lovelace\t");
    expect(rendered.text).toContain("Form\tAuthor animation or consulting inquiry");
    expect(rendered.text).toContain("I\u2019m a domain investor");
  });

  it("humanizes whatever field keys were submitted, including the retired chat fields", () => {
    const input = JSON.parse(fixture("inquiry-alert-legacy.fields.json")) as {
      formType: string;
      fields: Record<string, string>;
    };
    const rendered = renderInquiryAlert(input);
    expect(rendered.subject).toBe("AIFA Website inquiry: New inquiry");
    expect(rendered.html).toBe(fixture("inquiry-alert-legacy.html"));
    const nameAt = rendered.html.indexOf(">Name<");
    const organization = renderInquiryAlert({
      formType: "Consulting inquiry",
      fields: { name: "Ada Lovelace", email: "ada@example.com", organization: "Analytical Engines" },
    }).html;
    expect(organization.indexOf(">Name<")).toBeLessThan(organization.indexOf(">Email<"));
    expect(organization.indexOf(">Email<")).toBeLessThan(organization.indexOf(">Organization<"));
    expect(organization.indexOf(">Organization<")).toBeLessThan(organization.lastIndexOf(">Form<"));
    expect(nameAt).toBe(-1);
  });

  it("escapes HTML in inquiry fields", () => {
    const rendered = renderInquiryAlert({
      formType: "Consulting inquiry",
      fields: {
        name: `<img src=x onerror="alert(1)">`,
        email: "ada@example.com",
        message: `<script>alert(1)</script> & "quotes"`,
      },
    });
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).not.toContain("<img");
    expect(rendered.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(rendered.html).toContain("&amp;");
    expect(rendered.html).toContain("&quot;quotes&quot;");
    expect(rendered.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });

  it("strips header breaks out of the alert subject", () => {
    const rendered = renderInquiryAlert({
      formType: "Consulting inquiry\r\nBcc: evil@example.com",
      fields: { name: "Ada", email: "ada@example.com\r\nBcc: evil@example.com", message: "Hello there." },
    });
    expect(rendered.subject).not.toMatch(/[\r\n]/);
    expect(rendered.subject).toBe("AIFA Consulting inquiry Bcc: evil@example.com: ada@example.com Bcc: evil@example.com");
  });

  it("matches the captured auto-reply and uses the first name", () => {
    const rendered = renderInquiryAutoreply({ name: "Ada Lovelace" });
    expect(rendered.subject).toBe("AI Film Academy: Your Inquiry Is In \u2014 What Happens Next");
    expect(rendered.replyTo).toBe("brandon@aifilmacademy.com");
    expect(rendered.html).toBe(fixture("inquiry-autoreply.html"));
    expect(rendered.text).toBe(fixture("inquiry-autoreply.txt"));
    expect(inquiryFirstName("Mary Jane")).toBe("Mary");
    expect(renderInquiryAutoreply({ name: "   " }).html).toContain("<p>Hi there,</p>");
    expect(renderInquiryAutoreply({ name: "Ada\r\nBcc: evil@example.com" }).text.startsWith("Hi Ada,")).toBe(true);
    const hostile = renderInquiryAutoreply({ name: "<b>Ada</b>" });
    expect(hostile.html).toContain("Hi &lt;b&gt;Ada&lt;/b&gt;,");
    expect(hostile.html).not.toContain("<b>");
  });

  it("matches the captured one-inquiry digest and formats the Pacific timestamp", () => {
    const rendered = renderInquiryDigest([
      {
        formType: "Author animation or consulting inquiry",
        fields: {
          name: "Ada Lovelace",
          email: "ada@example.com",
          message: "This message stays out of the details column.",
        },
        createdAt: "2026-12-06T16:21:54.000Z",
      },
    ]);
    expect(rendered.subject).toBe("AIFA Daily Inquiry Digest \u2014 1 new");
    expect(rendered.html).toBe(fixture("inquiry-digest.html"));
    expect(rendered.html).not.toContain("This message stays out of the details column.");
    expect(rendered.text).toContain("1 valid website inquiry since the last digest.");
    expect(formatPacificSubmitted(new Date("2026-12-07T04:00:02Z"))).toBe("Dec 6, 8:00 PM");
    expect(formatPacificSubmitted(new Date("2026-07-06T15:21:00Z"))).toBe("Jul 6, 8:21 AM");
  });

  it("pluralizes the digest and adds a count line only when one form type is repeated", () => {
    const repeated = renderInquiryDigest([
      {
        formType: "Events inquiry",
        fields: { name: "Ada Lovelace", email: "ada@example.com" },
        createdAt: "2026-11-19T18:00:00.000Z",
      },
      {
        formType: "Events inquiry",
        fields: { name: "Grace Hopper", email: "grace@example.com" },
        createdAt: "2026-11-19T19:00:00.000Z",
      },
      {
        formType: "Consulting inquiry",
        fields: { name: "Grace Hopper", email: "grace@example.com", message: "Hidden message" },
        createdAt: "2026-11-19T20:00:00.000Z",
      },
    ]);
    expect(repeated.subject).toBe("AIFA Daily Inquiry Digest \u2014 3 new");
    expect(repeated.html).toContain("<strong>3</strong> valid website inquiries since the last digest.");
    expect(repeated.html).toContain("Events inquiry: 2");
    expect(repeated.html).not.toContain("Consulting inquiry: 1");
    expect(repeated.html).not.toContain("Hidden message");
    const between = repeated.html.slice(repeated.html.indexOf("</p>") + 4, repeated.html.indexOf("<table"));
    expect(between).toContain("Events inquiry: 2");

    const distinct = renderInquiryDigest([
      {
        formType: "Events inquiry",
        fields: { name: "Ada Lovelace", email: "ada@example.com" },
        createdAt: "2026-11-19T18:00:00.000Z",
      },
      {
        formType: "Consulting inquiry",
        fields: { name: "Grace Hopper", email: "grace@example.com" },
        createdAt: "2026-11-19T19:00:00.000Z",
      },
    ]);
    const gap = distinct.html.slice(distinct.html.indexOf("</p>") + 4, distinct.html.indexOf("<table"));
    expect(gap).toBe("");
    expect(distinct.subject).toBe("AIFA Daily Inquiry Digest \u2014 2 new");
  });

  it("renders an unknown lead when the digest row has no name", () => {
    const rendered = renderInquiryDigest([
      {
        formType: "Events inquiry",
        fields: { email: "ada@example.com" },
        createdAt: "2026-12-06T16:21:54.000Z",
      },
    ]);
    expect(rendered.html).toContain(">Unknown</td>");
    expect(rendered.html).not.toContain("mailto:");
  });
});
