import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliverAifaForm } from "./formDelivery";

describe("formDelivery client helper", () => {
  it("posts to the same-origin inquiry route and does not embed an n8n webhook URL", () => {
    const source = fs.readFileSync(path.resolve("client/src/lib/formDelivery.ts"), "utf8");
    expect(source).toContain('"/api/inquiry"');
    expect(source).not.toMatch(/n8n\.cloud/);
    expect(source).not.toMatch(/https:\/\//);
  });

  describe("duplicate-submit guard", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("refuses a second submit while the first is still in flight, then allows a new one", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const fetchMock = vi.fn(async () => {
        await gate;
        return { ok: true, json: async () => ({ success: true }) } as unknown as Response;
      });
      vi.stubGlobal("fetch", fetchMock);
      vi.stubGlobal("window", { location: { pathname: "/contact" } });

      const first = deliverAifaForm("contact", { name: "A" });
      await expect(deliverAifaForm("contact", { name: "A" })).rejects.toThrow(/already being sent/i);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      release();
      await expect(first).resolves.toMatchObject({ success: true });

      await expect(deliverAifaForm("contact", { name: "B" })).resolves.toMatchObject({ success: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("releases the guard after a failed request so the visitor can retry", async () => {
      vi.stubGlobal("window", { location: { pathname: "/contact" } });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: false, json: async () => ({ success: false, error: "nope" }) }) as unknown as Response),
      );
      await expect(deliverAifaForm("contact", {})).rejects.toThrow("nope");
      await expect(deliverAifaForm("contact", {})).rejects.toThrow("nope");
    });
  });
});
