const AIFA_INQUIRY_URL = "/api/inquiry";

type FormDeliveryResponse = {
  success?: boolean;
  error?: string;
};

export type InquiryAntiSpam = {
  turnstileToken?: string | null;
  honeypot?: string;
  elapsedMs?: number;
};

let inFlight = 0;

type TrackingWindow = Window & {
  gtag?: (...args: unknown[]) => void;
  clarity?: (...args: unknown[]) => void;
};

// Fires only after the server confirmed the inquiry. No name, email, phone or message is sent.
function trackLeadSubmitted(formType: string) {
  try {
    const w = window as TrackingWindow;
    w.gtag?.("event", "generate_lead", {
      form_type: formType,
      page_path: window.location.pathname,
    });
    w.clarity?.("event", "inquiry_submitted");
  } catch {
    // Tracking must never block a form.
  }
}

export async function deliverAifaForm(
  formType: string,
  fields: Record<string, string>,
  antiSpam?: InquiryAntiSpam,
) {
  if (inFlight > 0) {
    throw new Error("Your inquiry is already being sent. Please wait a moment.");
  }

  inFlight += 1;
  try {
    const response = await fetch(AIFA_INQUIRY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formType,
        fields,
        turnstileToken: antiSpam?.turnstileToken ?? null,
        honeypot: antiSpam?.honeypot ?? "",
        elapsedMs: antiSpam?.elapsedMs,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as FormDeliveryResponse;
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || "We could not send your inquiry right now. Please try again shortly.");
    }

    trackLeadSubmitted(formType);
    return payload as FormDeliveryResponse;
  } finally {
    inFlight -= 1;
  }
}
