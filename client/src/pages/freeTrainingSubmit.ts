export const FREE_TRAINING_SECURITY_MESSAGE = "Please complete the security check and try again.";
export const FREE_TRAINING_SEND_FAILURE_MESSAGE =
  "We couldn't send your request right now. Please try again in a minute.";
export const FREE_TRAINING_VALIDATION_MESSAGE = "Please enter your first name and a valid email.";

const VERIFICATION_FAILED = /verification failed/i;

export type FreeTrainingResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function readFreeTrainingServerError(response: { json: () => Promise<unknown> }): Promise<string | null> {
  try {
    const data = await response.json();
    if (!isRecord(data) || typeof data.error !== "string") return null;
    const error = data.error.trim();
    return error || null;
  } catch {
    return null;
  }
}

function isNameEmailValidation(serverError: string): boolean {
  return /first name/i.test(serverError) && /email/i.test(serverError);
}

export function freeTrainingSubmitMessage(input: {
  turnstileToken: string | null;
  status?: number;
  serverError?: string | null;
}): string {
  if (!input.turnstileToken) return FREE_TRAINING_SECURITY_MESSAGE;
  const serverError = input.serverError?.trim() ?? "";
  if (VERIFICATION_FAILED.test(serverError)) return FREE_TRAINING_SECURITY_MESSAGE;
  const status = input.status ?? 0;
  if (status >= 500) return serverError || FREE_TRAINING_SEND_FAILURE_MESSAGE;
  if (status === 400 && isNameEmailValidation(serverError)) return FREE_TRAINING_VALIDATION_MESSAGE;
  if (serverError) return serverError;
  return FREE_TRAINING_SEND_FAILURE_MESSAGE;
}

export async function settleFreeTrainingSubmit(input: {
  turnstileToken: string | null;
  post: () => Promise<FreeTrainingResponse>;
  resetTurnstile: () => void;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!input.turnstileToken) {
    input.resetTurnstile();
    return { ok: false, message: FREE_TRAINING_SECURITY_MESSAGE };
  }

  let response: FreeTrainingResponse;
  try {
    response = await input.post();
  } catch {
    input.resetTurnstile();
    return { ok: false, message: FREE_TRAINING_SEND_FAILURE_MESSAGE };
  }

  if (response.ok) return { ok: true };

  const serverError = await readFreeTrainingServerError(response);
  input.resetTurnstile();
  return {
    ok: false,
    message: freeTrainingSubmitMessage({
      turnstileToken: input.turnstileToken,
      status: response.status,
      serverError,
    }),
  };
}
