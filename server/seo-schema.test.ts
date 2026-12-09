import { describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({
  default: { post: vi.fn(), get: vi.fn(), isAxiosError: () => false },
}));

import { buildRouteStructuredData } from "./index";

type Node = Record<string, unknown> & { "@type": string };

function graphFor(path: string, title: string, description: string): Node[] {
  const url = `https://www.aifilmacademy.com${path}`;
  return JSON.parse(buildRouteStructuredData(url, { title, description }))["@graph"] as Node[];
}

describe("route structured data", () => {
  it("adds a free Course to /free-video-training only", () => {
    const graph = graphFor("/free-video-training", "Free AI Filmmaking Training | AI Film Academy", "Watch the training.");
    const course = graph.find((node) => node["@type"] === "Course");
    expect(course).toBeTruthy();
    expect(course?.isAccessibleForFree).toBe(true);
    expect(course?.provider).toEqual({ "@id": "https://www.aifilmacademy.com/#organization" });
    expect((course?.offers as Record<string, unknown>).price).toBe("0");
    expect(graphFor("/faq", "FAQ | AI Film Academy", "Answers.").some((node) => node["@type"] === "Course")).toBe(false);
  });

  it("describes the organization with profiles and a contact point", () => {
    const org = graphFor("/faq", "FAQ | AI Film Academy", "Answers.").find((node) => node["@type"] === "Organization");
    expect(org?.sameAs).toContain("https://www.instagram.com/theaifilmacademy/");
    expect((org?.contactPoint as Record<string, unknown>).email).toBe("brandon@aifilmacademy.com");
  });

  it("keeps the home page graph to organization and website", () => {
    const graph = graphFor("/", "AI Film Academy", "Home.");
    expect(graph.map((node) => node["@type"])).toEqual(["Organization", "WebSite"]);
  });
});
