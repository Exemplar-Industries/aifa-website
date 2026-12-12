export const FREE_VIDEO_TRAINING_GROUP_ID = "195210302806034154";

const MAILERLITE_ORIGIN = "https://connect.mailerlite.com";
const DEFAULT_TIMEOUT_MS = 10_000;

export type MailerLiteUpsertResult =
  | { ok: true; subscriberId: string; created: boolean }
  | { ok: false; status: number };

export type MailerLiteClient = {
  upsertFreeTrainingSubscriber(input: { email: string; firstName: string }): Promise<MailerLiteUpsertResult>;
};

type FetchResponse = { status: number; json: unknown };

function readSubscriberId(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const data = (json as { data?: unknown }).data;
  if (!data || typeof data !== "object") return null;
  const id = (data as { id?: unknown }).id;
  if (typeof id === "string" && id.trim()) return id.trim();
  if (typeof id === "number" && Number.isFinite(id)) return String(id);
  return null;
}

export function createMailerLiteClient(options: {
  token: string;
  groupId: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): MailerLiteClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const token = options.token;
  const groupId = options.groupId;

  async function request(url: string, method: string, body?: string): Promise<FetchResponse> {
    try {
      const response = await fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const json = (await response.json().catch(() => null)) as unknown;
      return { status: response.status, json };
    } catch {
      return { status: 0, json: null };
    }
  }

  return {
    async upsertFreeTrainingSubscriber(input) {
      const email = input.email.trim().toLowerCase();
      const createdResponse = await request(
        `${MAILERLITE_ORIGIN}/api/subscribers`,
        "POST",
        JSON.stringify({
          email,
          fields: { name: input.firstName.trim() },
          groups: [groupId],
          status: "active",
        }),
      );
      let subscriberId = readSubscriberId(createdResponse.json);
      let created = createdResponse.status === 201;
      const duplicateStatus =
        createdResponse.status === 409 || createdResponse.status === 422 || createdResponse.status === 404;
      if (!subscriberId && duplicateStatus) {
        const existing = await request(
          `${MAILERLITE_ORIGIN}/api/subscribers/${encodeURIComponent(email)}`,
          "GET",
        );
        subscriberId = readSubscriberId(existing.json);
        created = false;
        if (!subscriberId) return { ok: false, status: existing.status || createdResponse.status };
      } else if (!subscriberId || (createdResponse.status !== 200 && createdResponse.status !== 201)) {
        return { ok: false, status: createdResponse.status };
      }

      const assigned = await request(
        `${MAILERLITE_ORIGIN}/api/subscribers/${encodeURIComponent(subscriberId)}/groups/${encodeURIComponent(groupId)}`,
        "POST",
        "{}",
      );
      // 409/422 on the group call means the subscriber is already in the group. A later signup must stay successful.
      if (
        assigned.status === 200 ||
        assigned.status === 201 ||
        assigned.status === 204 ||
        assigned.status === 409 ||
        assigned.status === 422
      ) {
        return { ok: true, subscriberId, created };
      }
      return { ok: false, status: assigned.status };
    },
  };
}

export function createMailerLiteClientFromEnv(
  env: NodeJS.ProcessEnv,
  fetchImpl?: typeof fetch,
): MailerLiteClient | null {
  const token = env.MAILERLITE_API_TOKEN?.trim() ?? "";
  if (!token) return null;
  const groupId = env.MAILERLITE_FREE_TRAINING_GROUP_ID?.trim() || FREE_VIDEO_TRAINING_GROUP_ID;
  return createMailerLiteClient({ token, groupId, fetchImpl });
}
