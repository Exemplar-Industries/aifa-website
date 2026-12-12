import { describe, expect, it, vi } from "vitest";
import { runDigestTick } from "./inquiry-jobs";
import { createMemoryInquiryStore } from "./inquiry-store";
import { createInquiryMailerWithSenders, type DeliveryMessage } from "./mailer";

const WINTER_EIGHT_PM = new Date("2026-12-07T04:00:00.000Z");
const BEFORE_WINDOW = new Date("2026-12-07T03:59:00.000Z");
const SPRING_EIGHT_PM = new Date("2026-03-09T03:00:00.000Z");

function harness() {
  const store = createMemoryInquiryStore();
  const sent: DeliveryMessage[] = [];
  const mailer = createInquiryMailerWithSenders({
    alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
    digestFrom: "Brandon P <llcexemplar@gmail.com>",
    alert: { async send() { throw new Error("digest must use the llc mailbox"); } },
    llc: {
      async send(message) {
        sent.push(message);
      },
    },
  });
  return { store, sent, mailer };
}

async function seed(store: ReturnType<typeof createMemoryInquiryStore>, shadow: boolean, email = "ada@example.com") {
  return store.insert({
    formType: "Author animation or consulting inquiry",
    fields: { name: shadow ? "Shadow Lead" : "Ada Lovelace", email, message: "book trailer" },
    shadow,
    createdAt: "2026-12-06T16:21:54.000Z",
  });
}

describe("daily inquiry digest", () => {
  it("sends the live digest once at 8 PM Pacific and skips an empty evening", async () => {
    const { store, sent, mailer } = harness();
    const row = await seed(store, false);
    await seed(store, true, "shadow-lead@example.com");
    const env = { AIFA_INQUIRY_DELIVERY_MODE: "direct", AIFA_DIGEST_TO: "brandon@aifilmacademy.com" };

    expect(await runDigestTick(BEFORE_WINDOW, { env, store, mailer })).toBe("skipped");
    expect(sent).toHaveLength(0);

    expect(await runDigestTick(WINTER_EIGHT_PM, { env, store, mailer })).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: "Brandon P <llcexemplar@gmail.com>",
      to: "brandon@aifilmacademy.com",
      subject: "AIFA Daily Inquiry Digest \u2014 1 new",
    });
    expect(sent[0]?.html).toContain("Ada Lovelace");
    expect(sent[0]?.html).not.toContain("Shadow Lead");
    expect(sent[0]?.html).not.toContain("book trailer");
    expect(store.digestKeys()).toEqual(["2026-12-06"]);
    expect(store.rows().find((item) => item.id === row.id)?.digestedAt).toBeTruthy();
    expect(store.rows().find((item) => item.shadow)?.digestedAt).toBeNull();

    expect(await runDigestTick(new Date("2026-12-07T04:10:00.000Z"), { env, store, mailer })).toBe("skipped");
    expect(sent).toHaveLength(1);
  });

  it("sends nothing on an evening with no live inquiries and retries after an SMTP failure", async () => {
    const store = createMemoryInquiryStore();
    const sent: DeliveryMessage[] = [];
    let fail = true;
    const mailer = createInquiryMailerWithSenders({
      alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
      digestFrom: "Brandon P <llcexemplar@gmail.com>",
      alert: { async send() { throw new Error("unused"); } },
      llc: {
        async send(message) {
          if (fail) throw Object.assign(new Error("smtp down"), { code: "ECONNECTION" });
          sent.push(message);
        },
      },
    });
    const env = { AIFA_INQUIRY_DELIVERY_MODE: "direct" };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runDigestTick(WINTER_EIGHT_PM, { env, store, mailer })).toBe("skipped");
    expect(sent).toHaveLength(0);
    expect(store.digestKeys()).toEqual([]);

    await seed(store, false);
    expect(await runDigestTick(WINTER_EIGHT_PM, { env, store, mailer })).toBe("skipped");
    expect(sent).toHaveLength(0);
    expect(store.digestKeys()).toEqual([]);
    expect(store.rows()[0]?.digestedAt).toBeNull();
    expect(error.mock.calls.flat().join(" ")).not.toContain("ada@example.com");

    fail = false;
    expect(await runDigestTick(new Date("2026-12-07T04:05:00.000Z"), { env, store, mailer })).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(store.rows()[0]?.digestedAt).toBeTruthy();
    error.mockRestore();
  });

  it("uses the Pacific date for the claim across the spring-forward evening", async () => {
    const { store, sent, mailer } = harness();
    await store.insert({
      formType: "Events inquiry",
      fields: { name: "Ada Lovelace", email: "ada@example.com" },
      shadow: false,
      createdAt: "2026-03-08T18:00:00.000Z",
    });
    const env = { AIFA_INQUIRY_DELIVERY_MODE: "direct" };
    expect(await runDigestTick(new Date("2026-03-09T02:59:00.000Z"), { env, store, mailer })).toBe("skipped");
    expect(await runDigestTick(SPRING_EIGHT_PM, { env, store, mailer })).toBe("sent");
    expect(store.digestKeys()).toEqual(["2026-03-08"]);
    expect(sent[0]?.to).toBe("brandon@aifilmacademy.com");
  });

  it("sends a shadow digest only to the shadow inbox and never to a lead", async () => {
    const { store, sent, mailer } = harness();
    await seed(store, true, "lead@example.com");
    const env = {
      AIFA_INQUIRY_DELIVERY_MODE: "shadow",
      AIFA_SHADOW_TO: "shadow-inbox@example.com",
      AIFA_DIGEST_TO: "brandon@aifilmacademy.com",
    };
    expect(await runDigestTick(WINTER_EIGHT_PM, { env, store, mailer })).toBe("sent");
    expect(sent.map((message) => message.to)).toEqual(["shadow-inbox@example.com"]);
    expect(sent[0]?.subject).toBe("[SHADOW] AIFA Daily Inquiry Digest \u2014 1 new");
    expect(sent.every((message) => message.to !== "lead@example.com")).toBe(true);

    const blocked = createMemoryInquiryStore();
    const blockedSent: DeliveryMessage[] = [];
    const blockedMailer = createInquiryMailerWithSenders({
      alertFrom: "AI Film Academy <brandon@aifilmacademy.com>",
      digestFrom: "Brandon P <llcexemplar@gmail.com>",
      alert: { async send() {} },
      llc: { async send(message) { blockedSent.push(message); } },
    });
    await blocked.insert({
      formType: "Events inquiry",
      fields: { name: "Lead", email: "lead@example.com" },
      shadow: true,
      createdAt: "2026-12-06T16:21:54.000Z",
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await runDigestTick(WINTER_EIGHT_PM, {
        env: { AIFA_INQUIRY_DELIVERY_MODE: "shadow", AIFA_SHADOW_TO: "lead@example.com" },
        store: blocked,
        mailer: blockedMailer,
      }),
    ).toBe("skipped");
    expect(blockedSent).toEqual([]);
    expect(blocked.digestKeys()).toEqual([]);
    error.mockRestore();
  });

  it("does not send while delivery is still on n8n", async () => {
    const { store, sent, mailer } = harness();
    await seed(store, false);
    expect(await runDigestTick(WINTER_EIGHT_PM, { env: { AIFA_INQUIRY_DELIVERY_MODE: "n8n" }, store, mailer })).toBe("skipped");
    expect(await runDigestTick(WINTER_EIGHT_PM, { env: {}, store, mailer })).toBe("skipped");
    expect(sent).toEqual([]);
    expect(store.digestKeys()).toEqual([]);
  });
});
