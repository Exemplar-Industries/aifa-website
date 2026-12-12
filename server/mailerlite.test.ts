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
});
