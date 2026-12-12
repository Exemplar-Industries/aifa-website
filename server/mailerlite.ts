export const FREE_VIDEO_TRAINING_GROUP_ID = "195210302806034154";
export const PAID_ALL_MEMBERS_GROUP_ID = "185625768307459389";
export const PAID_MONTHLY_GROUP_ID = "185625754563774181";
export const PAID_ANNUAL_GROUP_ID = "185625758001006276";

const MAILERLITE_ORIGIN = "https://connect.mailerlite.com";
const DEFAULT_TIMEOUT_MS = 10_000;

export type MailerLiteUpsertResult =
  | { ok: true; subscriberId: string; created: boolean }
  | { ok: false; status: number };

export type PaidBillingCycle = "monthly" | "annual";

export type PaidMembershipAssignment =
  | { ok: true; action: "created" | "grouped" | "skipped"; subscriberId: string | null }
  | { ok: false; status: number };

export type MailerLiteClient = {
  upsertFreeTrainingSubscriber(input: { email: string; firstName: string }): Promise<MailerLiteUpsertResult>;
  assignPaidMembership(input: {
    email: string;
    name: string;
    billingCycle: PaidBillingCycle;
  }): Promise<PaidMembershipAssignment>;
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

function readSubscriberStatus(json: unknown): string {
  if (!json || typeof json !== "object") return "";
  const data = (json as { data?: unknown }).data;
  if (!data || typeof data !== "object") return "";
  const status = (data as { status?: unknown }).status;
  return typeof status === "string" ? status : "";
}

function groupAssigned(status: number): boolean {
  return status === 200 || status === 201 || status === 204 || status === 409 || status === 422;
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

    async assignPaidMembership(input) {
      const email = input.email.trim().toLowerCase();
      if (input.billingCycle !== "monthly" && input.billingCycle !== "annual") {
        return { ok: false, status: 0 };
      }
      const billingGroupId = input.billingCycle === "monthly" ? PAID_MONTHLY_GROUP_ID : PAID_ANNUAL_GROUP_ID;
      const existing = await request(
        `${MAILERLITE_ORIGIN}/api/subscribers/${encodeURIComponent(email)}`,
        "GET",
      );
      const subscriberId = readSubscriberId(existing.json);
      if (existing.status === 200 && subscriberId) {
        if (readSubscriberStatus(existing.json) !== "active") {
          return { ok: true, action: "skipped", subscriberId };
        }
        const allMembers = await request(
          `${MAILERLITE_ORIGIN}/api/subscribers/${encodeURIComponent(subscriberId)}/groups/${encodeURIComponent(PAID_ALL_MEMBERS_GROUP_ID)}`,
          "POST",
          "{}",
        );
        if (!groupAssigned(allMembers.status)) return { ok: false, status: allMembers.status };
        const billing = await request(
          `${MAILERLITE_ORIGIN}/api/subscribers/${encodeURIComponent(subscriberId)}/groups/${encodeURIComponent(billingGroupId)}`,
          "POST",
          "{}",
        );
        if (!groupAssigned(billing.status)) return { ok: false, status: billing.status };
        return { ok: true, action: "grouped", subscriberId };
      }
      // A failed lookup must not create the buyer: they may already be unsubscribed.
      if (existing.status !== 404) return { ok: false, status: existing.status };
      const created = await request(
        `${MAILERLITE_ORIGIN}/api/subscribers`,
        "POST",
        JSON.stringify({
          email,
          fields: { name: input.name.trim() },
          groups: [PAID_ALL_MEMBERS_GROUP_ID, billingGroupId],
          status: "active",
        }),
      );
      const createdId = readSubscriberId(created.json);
      if ((created.status === 200 || created.status === 201) && createdId) {
        return { ok: true, action: "created", subscriberId: createdId };
      }
      return { ok: false, status: created.status };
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
