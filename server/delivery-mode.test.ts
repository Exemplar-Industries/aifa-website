import { describe, expect, it } from "vitest";
import {
  alertRecipient,
  digestRecipient,
  freeTrainingDeliveryMode,
  inquiryDeliveryMode,
  paidPurchaseDeliveryMode,
  shadowInbox,
} from "./delivery-mode";

describe("delivery mode flags", () => {
  it("keeps inquiry delivery on n8n unless the flag is shadow or direct", () => {
    expect(inquiryDeliveryMode({})).toBe("n8n");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: "n8n" })).toBe("n8n");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: " DIRECT " })).toBe("direct");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: "shadow" })).toBe("shadow");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: "dual" })).toBe("n8n");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: "both" })).toBe("n8n");
    expect(inquiryDeliveryMode({ AIFA_INQUIRY_DELIVERY_MODE: "live" })).toBe("n8n");
  });

  it("treats free-training dual and shadow as the parallel both mode", () => {
    expect(freeTrainingDeliveryMode({})).toBe("n8n");
    expect(freeTrainingDeliveryMode({ AIFA_FREE_TRAINING_DELIVERY_MODE: "both" })).toBe("both");
    expect(freeTrainingDeliveryMode({ AIFA_FREE_TRAINING_DELIVERY_MODE: "dual" })).toBe("both");
    expect(freeTrainingDeliveryMode({ AIFA_FREE_TRAINING_DELIVERY_MODE: "shadow" })).toBe("both");
    expect(freeTrainingDeliveryMode({ AIFA_FREE_TRAINING_DELIVERY_MODE: "direct" })).toBe("direct");
    expect(freeTrainingDeliveryMode({ AIFA_FREE_TRAINING_DELIVERY_MODE: "live" })).toBe("n8n");
  });

  it("keeps paid-purchase delivery on n8n unless the flag is direct", () => {
    expect(paidPurchaseDeliveryMode({})).toBe("n8n");
    expect(paidPurchaseDeliveryMode({ AIFA_PAID_PURCHASE_DELIVERY_MODE: "n8n" })).toBe("n8n");
    expect(paidPurchaseDeliveryMode({ AIFA_PAID_PURCHASE_DELIVERY_MODE: " DIRECT " })).toBe("direct");
    expect(paidPurchaseDeliveryMode({ AIFA_PAID_PURCHASE_DELIVERY_MODE: "shadow" })).toBe("n8n");
    expect(paidPurchaseDeliveryMode({ AIFA_PAID_PURCHASE_DELIVERY_MODE: "both" })).toBe("n8n");
  });

  it("defaults internal recipients and refuses a shadow inbox that is not one email address", () => {
    expect(alertRecipient({})).toBe("brandon@aifilmacademy.com");
    expect(digestRecipient({})).toBe("brandon@aifilmacademy.com");
    expect(alertRecipient({ AIFA_INQUIRY_ALERT_TO: "ops@example.com" })).toBe("ops@example.com");
    expect(shadowInbox({})).toBeNull();
    expect(shadowInbox({ AIFA_SHADOW_TO: "shadow-inbox@example.com" })).toBe("shadow-inbox@example.com");
    expect(shadowInbox({ AIFA_SHADOW_TO: "one@example.com,two@example.com" })).toBeNull();
    expect(shadowInbox({ AIFA_SHADOW_TO: "shadow@example.com\r\nBcc: evil@example.com" })).toBeNull();
  });
});
