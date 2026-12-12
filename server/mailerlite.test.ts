import { describe, expect, it, vi } from "vitest";
import { createMailerLiteClient, createMailerLiteClientFromEnv, FREE_VIDEO_TRAINING_GROUP_ID } from "./mailerlite";

const TOKEN = "mltok_test_do_not_log";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("MailerLite client", () => {
  it("creates a subscriber and assigns the group from env", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/api/subscribers")) return jsonResponse(201, { data: { id: "sub_1" } });
      return jsonResponse(200, { data: { id: "group" } });
    }) as typeof fetch;

    const client = createMailerLiteClientFromEnv(
      { MAILERLITE_API_TOKEN: TOKEN, MAILERLITE_FREE_TRAINING_GROUP_ID: "424242" },
      fetchImpl,
    );
    const result = await client!.upsertFreeTrainingSubscriber({ email: "Ada@Example.com", firstName: "Ada" });
    expect(result).toEqual({ ok: true, subscriberId: "sub_1", created: true });
    expect(calls[0]?.url).toBe("https://connect.mailerlite.com/api/subscribers");
    expect(calls[0]?.url).not.toContain(TOKEN);
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      email: "ada@example.com",
      fields: { name: "Ada" },
      groups: ["424242"],
      status: "active",
    });
    expect(String((calls[0]?.init?.headers as Record<string, string>).Authorization)).toBe(`Bearer ${TOKEN}`);
    expect(calls[1]?.url).toBe("https://connect.mailerlite.com/api/subscribers/sub_1/groups/424242");
    expect(calls.some((call) => call.url.includes("turnstile"))).toBe(false);
  });

  it("uses the Free Video Training group when the env var is unset", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith("/api/subscribers")) return jsonResponse(201, { data: { id: "sub_2" } });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const client = createMailerLiteClientFromEnv({ MAILERLITE_API_TOKEN: TOKEN }, fetchImpl);
    const result = await client!.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    expect(result.ok).toBe(true);
    expect(urls[1]).toContain(`/groups/${FREE_VIDEO_TRAINING_GROUP_ID}`);
  });

  it("updates an existing subscriber and still assigns the group", async () => {
    let subscriberPosts = 0;
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/subscribers")) {
        subscriberPosts += 1;
        return jsonResponse(subscriberPosts === 1 ? 201 : 200, { data: { id: "sub_9" } });
      }
      return jsonResponse(200, {});
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const first = await client.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    const second = await client.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    expect(first).toEqual({ ok: true, subscriberId: "sub_9", created: true });
    expect(second).toEqual({ ok: true, subscriberId: "sub_9", created: false });
  });

  it("loads an existing subscriber when the upsert says the email is already there", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      urls.push(url);
      if (init?.method === "POST" && url.endsWith("/api/subscribers")) return jsonResponse(422, { message: "exists" });
      if (init?.method === "GET") return jsonResponse(200, { data: { id: "sub_9" } });
      return jsonResponse(409, {});
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    expect(result).toEqual({ ok: true, subscriberId: "sub_9", created: false });
    expect(urls[1]).toBe("https://connect.mailerlite.com/api/subscribers/ada%40example.com");
  });

  it("returns the failure status on a 500 and does not log the token", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return jsonResponse(500, { message: `leaked ${TOKEN}` });
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    expect(result).toEqual({ ok: false, status: 500 });
    expect(urls).toEqual(["https://connect.mailerlite.com/api/subscribers"]);
    expect(error.mock.calls.flat().join(" ")).not.toContain(TOKEN);
    error.mockRestore();
  });

  it("times out without logging the token", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        const abort = () => reject(Object.assign(new Error(`aborted ${TOKEN}`), { name: "AbortError" }));
        if (!signal) {
          abort();
          return;
        }
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      })) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl, timeoutMs: 20 });
    const result = await client.upsertFreeTrainingSubscriber({ email: "ada@example.com", firstName: "Ada" });
    expect(result).toEqual({ ok: false, status: 0 });
    expect(error.mock.calls.flat().join(" ")).not.toContain(TOKEN);
    error.mockRestore();
  });

  it("returns null when the token is missing", () => {
    expect(createMailerLiteClientFromEnv({})).toBeNull();
  });

  it("does not add an unsubscribed buyer to the paid groups", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method ?? "GET" });
      return jsonResponse(200, { data: { id: "sub_u", status: "unsubscribed" } });
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.assignPaidMembership({
      email: "Buyer@Example.com",
      name: "Ada Lovelace",
      billingCycle: "monthly",
    });
    expect(result).toEqual({ ok: true, action: "skipped", subscriberId: "sub_u" });
    expect(calls).toEqual([
      { url: "https://connect.mailerlite.com/api/subscribers/buyer%40example.com", method: "GET" },
    ]);
  });

  it("leaves a bounced or unconfirmed buyer unchanged", async () => {
    const methods: string[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      methods.push(init?.method ?? "GET");
      return jsonResponse(200, { data: { id: "sub_b", status: "bounced" } });
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const bounced = await client.assignPaidMembership({
      email: "ada@example.com",
      name: "Ada",
      billingCycle: "annual",
    });
    expect(bounced).toEqual({ ok: true, action: "skipped", subscriberId: "sub_b" });
    expect(methods).toEqual(["GET"]);
  });

  it("creates a missing buyer in All Members and the monthly group", async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? String(init.body) : undefined });
      if (init?.method === "GET") return jsonResponse(404, { message: "Not found" });
      return jsonResponse(201, { data: { id: "sub_new" } });
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.assignPaidMembership({
      email: "Ada@Example.com",
      name: "Ada Lovelace",
      billingCycle: "monthly",
    });
    expect(result).toEqual({ ok: true, action: "created", subscriberId: "sub_new" });
    expect(calls).toHaveLength(2);
    expect(JSON.parse(calls[1]?.body ?? "")).toEqual({
      email: "ada@example.com",
      fields: { name: "Ada Lovelace" },
      groups: ["185625768307459389", "185625754563774181"],
      status: "active",
    });
    expect(calls[1]?.url).toBe("https://connect.mailerlite.com/api/subscribers");
  });

  it("adds an active buyer to All Members and then the annual group", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(`${init?.method ?? "GET"} ${String(input)}`);
      if ((init?.method ?? "GET") === "GET") return jsonResponse(200, { data: { id: "sub_a", status: "active" } });
      return jsonResponse(200, { data: { id: "group" } });
    }) as typeof fetch;
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.assignPaidMembership({
      email: "ada@example.com",
      name: "Ada Lovelace",
      billingCycle: "annual",
    });
    expect(result).toEqual({ ok: true, action: "grouped", subscriberId: "sub_a" });
    expect(urls).toEqual([
      "GET https://connect.mailerlite.com/api/subscribers/ada%40example.com",
      "POST https://connect.mailerlite.com/api/subscribers/sub_a/groups/185625768307459389",
      "POST https://connect.mailerlite.com/api/subscribers/sub_a/groups/185625758001006276",
    ]);
  });

  it("does not create a buyer when the lookup fails", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return jsonResponse(500, { message: `leaked ${TOKEN}` });
    }) as typeof fetch;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = createMailerLiteClient({ token: TOKEN, groupId: "424242", fetchImpl });
    const result = await client.assignPaidMembership({
      email: "ada@example.com",
      name: "Ada",
      billingCycle: "monthly",
    });
    expect(result).toEqual({ ok: false, status: 500 });
    expect(urls).toEqual(["https://connect.mailerlite.com/api/subscribers/ada%40example.com"]);
    expect(error.mock.calls.flat().join(" ")).not.toContain(TOKEN);
    error.mockRestore();
  });
});
