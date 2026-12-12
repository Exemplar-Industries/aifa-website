import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { createMemoryInquiryStore, createSupabaseInquiryStore } from "./inquiry-store";

const SERVICE_KEY = "service-role-test-key";

describe("inquiry store", () => {
  it("keeps the inquiry tables private to the service role", () => {
    const sql = fs.readFileSync(path.resolve("supabase/migrations/202612120001_website_inquiries.sql"), "utf8");
    expect(sql).toContain("alter table public.website_inquiries enable row level security");
    expect(sql).toContain("alter table public.website_inquiries force row level security");
    expect(sql).toContain("alter table public.digest_runs enable row level security");
    expect(sql).toContain("alter table public.digest_runs force row level security");
    expect(sql).toContain("revoke all on table public.website_inquiries from public, anon, authenticated");
    expect(sql).toContain("revoke all on table public.digest_runs from public, anon, authenticated");
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/grant .+ to anon/i);
    expect(sql).not.toMatch(/grant .+ to authenticated/i);
  });

  it("claims a digest run once and lists only the requested shadow flag", async () => {
    const store = createMemoryInquiryStore();
    const live = await store.insert({
      formType: "Events inquiry",
      fields: { name: "Ada", email: "ada@example.com" },
      shadow: false,
      createdAt: "2026-12-06T16:00:00.000Z",
    });
    await store.insert({
      formType: "Events inquiry",
      fields: { name: "Grace", email: "grace@example.com" },
      shadow: true,
      createdAt: "2026-12-06T17:00:00.000Z",
    });
    expect((await store.listUndigested(false)).map((row) => row.id)).toEqual([live.id]);
    expect(await store.claimDigestRun("2026-12-06", "2026-12-07T04:00:00.000Z")).toBe(true);
    expect(await store.claimDigestRun("2026-12-06", "2026-12-07T04:01:00.000Z")).toBe(false);
    await store.releaseDigestRun("2026-12-06");
    expect(store.digestKeys()).toEqual([]);
  });

  it("talks to PostgREST with the service role header and never puts that key in the URL", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let digestPosts = 0;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (init?.method === "POST" && url.endsWith("/website_inquiries")) {
        return new Response(JSON.stringify([{ id: "11111111-1111-4111-8111-111111111111", form_type: "Events inquiry", fields: { name: "Ada", email: "ada@example.com" }, created_at: "2026-12-06T16:00:00.000Z", shadow: false, alert_attempts: 0, autoreply_attempts: 0 }]), { status: 201 });
      }
      if (init?.method === "POST" && url.endsWith("/digest_runs")) {
        digestPosts += 1;
        if (digestPosts > 1) return new Response(JSON.stringify({ code: "23505" }), { status: 409 });
        return new Response(JSON.stringify([{ run_key: "2026-12-06" }]), { status: 201 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const store = createSupabaseInquiryStore(
      {
        AIFA_SUPABASE_URL: "https://example.supabase.co/",
        AIFA_SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      },
      fetchImpl,
    );
    expect(store).not.toBeNull();
    const row = await store!.insert({
      formType: "Events inquiry",
      fields: { name: "Ada", email: "ada@example.com" },
      shadow: false,
      createdAt: "2026-12-06T16:00:00.000Z",
    });
    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    await store!.listNeedingDelivery();
    await store!.listUndigested(false);
    expect(await store!.claimDigestRun("2026-12-06", "2026-12-07T04:00:00.000Z")).toBe(true);
    expect(await store!.claimDigestRun("2026-12-06", "2026-12-07T04:01:00.000Z")).toBe(false);

    for (const call of calls) {
      expect(call.url).not.toContain(SERVICE_KEY);
      const headers = call.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Bearer ${SERVICE_KEY}`);
      expect(headers.apikey).toBe(SERVICE_KEY);
    }
    const pending = calls.map((call) => decodeURIComponent(call.url)).find((url) => url.includes("alert_sent_at.is.null"));
    expect(pending).toContain("shadow.eq.false");
    expect(pending).toContain("autoreply_sent_at.is.null");
    expect(createSupabaseInquiryStore({ AIFA_SUPABASE_URL: "http://example.supabase.co", AIFA_SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY })).toBeNull();
    expect(createSupabaseInquiryStore({ AIFA_SUPABASE_URL: "https://example.supabase.co", AIFA_SUPABASE_ANON_KEY: "anon" })).toBeNull();
  });
});
