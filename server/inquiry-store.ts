import { INQUIRY_MAIL_MAX_ATTEMPTS } from "./inquiry-schedule";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RUN_KEY = /^\d{4}-\d{2}-\d{2}$/;

export type InquiryFieldMap = Record<string, string>;

export type StoredInquiry = {
  id: string;
  formType: string;
  fields: InquiryFieldMap;
  createdAt: string;
  alertSentAt: string | null;
  autoreplySentAt: string | null;
  digestedAt: string | null;
  shadow: boolean;
  alertAttempts: number;
  autoreplyAttempts: number;
};

export type NewInquiry = {
  formType: string;
  fields: InquiryFieldMap;
  shadow: boolean;
  createdAt: string;
};

export type InquiryStore = {
  insert(input: NewInquiry): Promise<StoredInquiry>;
  claimAlert(id: string, at: string): Promise<boolean>;
  releaseAlert(id: string): Promise<void>;
  claimAutoreply(id: string, at: string): Promise<boolean>;
  releaseAutoreply(id: string): Promise<void>;
  listNeedingDelivery(maxAttempts?: number): Promise<StoredInquiry[]>;
  listUndigested(shadow: boolean): Promise<StoredInquiry[]>;
  markDigested(ids: string[], at: string): Promise<void>;
  claimDigestRun(runKey: string, at: string): Promise<boolean>;
  releaseDigestRun(runKey: string): Promise<void>;
};

export type MemoryInquiryStore = InquiryStore & {
  rows(): StoredInquiry[];
  digestKeys(): string[];
};

function cloneInquiry(row: StoredInquiry): StoredInquiry {
  return { ...row, fields: { ...row.fields } };
}

export function createMemoryInquiryStore(): MemoryInquiryStore {
  const rows = new Map<string, StoredInquiry>();
  const digestRuns = new Set<string>();

  function requireRow(id: string): StoredInquiry {
    const row = rows.get(id);
    if (!row) throw new Error("Inquiry not found.");
    return row;
  }

  return {
    async insert(input) {
      const row: StoredInquiry = {
        id: crypto.randomUUID(),
        formType: input.formType,
        fields: { ...input.fields },
        createdAt: input.createdAt,
        alertSentAt: null,
        autoreplySentAt: null,
        digestedAt: null,
        shadow: input.shadow,
        alertAttempts: 0,
        autoreplyAttempts: 0,
      };
      rows.set(row.id, row);
      return cloneInquiry(row);
    },
    async claimAlert(id, at) {
      const row = requireRow(id);
      if (row.alertSentAt) return false;
      row.alertSentAt = at;
      return true;
    },
    async releaseAlert(id) {
      const row = requireRow(id);
      row.alertSentAt = null;
      row.alertAttempts += 1;
    },
    async claimAutoreply(id, at) {
      const row = requireRow(id);
      if (row.autoreplySentAt) return false;
      row.autoreplySentAt = at;
      return true;
    },
    async releaseAutoreply(id) {
      const row = requireRow(id);
      row.autoreplySentAt = null;
      row.autoreplyAttempts += 1;
    },
    async listNeedingDelivery(maxAttempts = INQUIRY_MAIL_MAX_ATTEMPTS) {
      return Array.from(rows.values())
        .filter(
          (row) =>
            (!row.alertSentAt && row.alertAttempts < maxAttempts) ||
            (!row.shadow && !row.autoreplySentAt && row.autoreplyAttempts < maxAttempts),
        )
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map(cloneInquiry);
    },
    async listUndigested(shadow) {
      return Array.from(rows.values())
        .filter((row) => row.shadow === shadow && !row.digestedAt)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map(cloneInquiry);
    },
    async markDigested(ids, at) {
      for (const id of ids) {
        const row = rows.get(id);
        if (row) row.digestedAt = at;
      }
    },
    async claimDigestRun(runKey) {
      if (digestRuns.has(runKey)) return false;
      digestRuns.add(runKey);
      return true;
    },
    async releaseDigestRun(runKey) {
      digestRuns.delete(runKey);
    },
    rows() {
      return Array.from(rows.values()).map(cloneInquiry);
    },
    digestKeys() {
      return Array.from(digestRuns);
    },
  };
}

type SupabaseConfig = { base: string; key: string };

function supabaseConfig(env: NodeJS.ProcessEnv): SupabaseConfig | null {
  const raw = env.AIFA_SUPABASE_URL?.trim() ?? "";
  const key = env.AIFA_SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!raw || !key) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
  return { base: `${parsed.origin}${parsed.pathname.replace(/\/$/, "")}`, key };
}

function storeError(scope: string, status: number): Error {
  return Object.assign(new Error(`${scope} failed`), { code: status });
}

function assertUuid(id: string): string {
  if (!UUID.test(id)) throw new Error("Invalid inquiry id.");
  return id;
}

function asFields(value: unknown): InquiryFieldMap {
  const source = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const fields: InquiryFieldMap = {};
  for (const [key, entry] of Object.entries(source as Record<string, unknown>)) {
    if (typeof entry === "string") fields[key] = entry;
  }
  return fields;
}

function asInquiry(value: Record<string, unknown>): StoredInquiry {
  return {
    id: String(value.id ?? ""),
    formType: typeof value.form_type === "string" ? value.form_type : "",
    fields: asFields(value.fields),
    createdAt: typeof value.created_at === "string" ? value.created_at : "",
    alertSentAt: typeof value.alert_sent_at === "string" ? value.alert_sent_at : null,
    autoreplySentAt: typeof value.autoreply_sent_at === "string" ? value.autoreply_sent_at : null,
    digestedAt: typeof value.digested_at === "string" ? value.digested_at : null,
    shadow: value.shadow === true,
    alertAttempts: Number(value.alert_attempts ?? 0) || 0,
    autoreplyAttempts: Number(value.autoreply_attempts ?? 0) || 0,
  };
}

const INQUIRY_SELECT =
  "id,form_type,fields,created_at,alert_sent_at,autoreply_sent_at,digested_at,shadow,alert_attempts,autoreply_attempts";

export function createSupabaseInquiryStore(
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch = fetch,
): InquiryStore | null {
  const config = supabaseConfig(env);
  if (!config) return null;
  const base = config.base;
  const key = config.key;

  async function rest(pathAndQuery: string, init: { method: string; body?: unknown; prefer?: string }): Promise<{ status: number; json: unknown }> {
    const response = await fetchImpl(`${base}/rest/v1/${pathAndQuery}`, {
      method: init.method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await response.json().catch(() => null)) as unknown;
    return { status: response.status, json };
  }

  function rowsFrom(json: unknown): StoredInquiry[] {
    if (!Array.isArray(json)) return [];
    return json.filter((entry) => entry && typeof entry === "object").map((entry) => asInquiry(entry as Record<string, unknown>));
  }

  async function patchInquiry(filter: string, body: Record<string, unknown>): Promise<StoredInquiry[]> {
    const result = await rest(`website_inquiries?${filter}`, {
      method: "PATCH",
      body,
      prefer: "return=representation",
    });
    if (!result.status || result.status >= 300) throw storeError("Inquiry store update", result.status);
    return rowsFrom(result.json);
  }

  async function readInquiry(id: string): Promise<StoredInquiry | null> {
    const result = await rest(`website_inquiries?id=eq.${assertUuid(id)}&select=${INQUIRY_SELECT}`, { method: "GET" });
    if (!result.status || result.status >= 300) throw storeError("Inquiry store read", result.status);
    return rowsFrom(result.json)[0] ?? null;
  }

  return {
    async insert(input) {
      const result = await rest("website_inquiries", {
        method: "POST",
        prefer: "return=representation",
        body: {
          form_type: input.formType,
          fields: input.fields,
          shadow: input.shadow,
          created_at: input.createdAt,
        },
      });
      const row = rowsFrom(result.json)[0];
      if (!result.status || result.status >= 300 || !row) throw storeError("Inquiry store insert", result.status);
      return row;
    },
    async claimAlert(id, at) {
      const updated = await patchInquiry(`id=eq.${assertUuid(id)}&alert_sent_at=is.null`, { alert_sent_at: at });
      return updated.length > 0;
    },
    async releaseAlert(id) {
      const current = await readInquiry(id);
      if (!current) return;
      await patchInquiry(`id=eq.${assertUuid(id)}`, {
        alert_sent_at: null,
        alert_attempts: current.alertAttempts + 1,
      });
    },
    async claimAutoreply(id, at) {
      const updated = await patchInquiry(`id=eq.${assertUuid(id)}&autoreply_sent_at=is.null`, { autoreply_sent_at: at });
      return updated.length > 0;
    },
    async releaseAutoreply(id) {
      const current = await readInquiry(id);
      if (!current) return;
      await patchInquiry(`id=eq.${assertUuid(id)}`, {
        autoreply_sent_at: null,
        autoreply_attempts: current.autoreplyAttempts + 1,
      });
    },
    async listNeedingDelivery(maxAttempts = INQUIRY_MAIL_MAX_ATTEMPTS) {
      const limit = String(maxAttempts);
      const or = `(and(alert_sent_at.is.null,alert_attempts.lt.${limit}),and(shadow.eq.false,autoreply_sent_at.is.null,autoreply_attempts.lt.${limit}))`;
      const params = new URLSearchParams({
        select: INQUIRY_SELECT,
        or,
        order: "created_at.asc",
        limit: "50",
      });
      const result = await rest(`website_inquiries?${params.toString()}`, { method: "GET" });
      if (!result.status || result.status >= 300) throw storeError("Inquiry store list", result.status);
      return rowsFrom(result.json);
    },
    async listUndigested(shadow) {
      const params = new URLSearchParams({
        select: INQUIRY_SELECT,
        digested_at: "is.null",
        shadow: `eq.${shadow ? "true" : "false"}`,
        order: "created_at.asc",
      });
      const result = await rest(`website_inquiries?${params.toString()}`, { method: "GET" });
      if (!result.status || result.status >= 300) throw storeError("Inquiry store list", result.status);
      return rowsFrom(result.json);
    },
    async markDigested(ids, at) {
      if (ids.length === 0) return;
      const filter = ids.map((id) => assertUuid(id)).join(",");
      await patchInquiry(`id=in.(${filter})`, { digested_at: at });
    },
    async claimDigestRun(runKey, at) {
      if (!RUN_KEY.test(runKey)) throw new Error("Invalid digest run key.");
      const result = await rest("digest_runs", {
        method: "POST",
        prefer: "return=representation",
        body: { run_key: runKey, sent_at: at },
      });
      if (result.status === 409) return false;
      if (!result.status || result.status >= 300) throw storeError("Digest claim", result.status);
      return true;
    },
    async releaseDigestRun(runKey) {
      if (!RUN_KEY.test(runKey)) throw new Error("Invalid digest run key.");
      const result = await rest(`digest_runs?run_key=eq.${runKey}`, { method: "DELETE" });
      if (result.status === 404) return;
      if (!result.status || result.status >= 300) throw storeError("Digest release", result.status);
    },
  };
}
