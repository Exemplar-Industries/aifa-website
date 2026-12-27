import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "..");
const configPath = path.join(repoRoot, ".github", "dependabot.yml");
const workflowsDir = path.join(repoRoot, ".github", "workflows");

function readDependabotConfig() {
  return fs.readFileSync(configPath, "utf8");
}

function ecosystemBlock(yaml: string, ecosystem: string) {
  const marker = `package-ecosystem: "${ecosystem}"`;
  const start = yaml.indexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const next = yaml.indexOf("package-ecosystem:", start + marker.length);
  return yaml.slice(start, next === -1 ? undefined : next);
}

describe("Dependabot config", () => {
  it("enables grouped weekly updates for npm and GitHub Actions", () => {
    const yaml = readDependabotConfig();

    expect(yaml).toMatch(/^version:\s*2\s*$/m);

    const ecosystems = [...yaml.matchAll(/package-ecosystem:\s*"([^"]+)"/g)].map((match) => match[1]);
    expect(ecosystems).toEqual(["npm", "github-actions"]);

    for (const ecosystem of ecosystems) {
      const block = ecosystemBlock(yaml, ecosystem);
      expect(block).toMatch(/directory:\s*"\/"/);
      expect(block).toMatch(/interval:\s*"weekly"/);
      expect(block).toMatch(/groups:/);
      expect(block).toMatch(/patterns:\s*\n\s*-\s*"\*"/);
    }
  });

  it("groups npm minor and patch version updates separately from majors", () => {
    const npm = ecosystemBlock(readDependabotConfig(), "npm");
    expect(npm).toMatch(/npm-minor-and-patch:/);
    expect(npm).toMatch(/applies-to:\s*version-updates/);
    expect(npm).toMatch(/update-types:\s*\n\s*-\s*"minor"\s*\n\s*-\s*"patch"/);
    expect(npm).not.toMatch(/update-types:[\s\S]*-\s*"major"/);
  });

  it("does not add a workflow that auto-merges Dependabot pull requests", () => {
    const workflowFiles = fs.readdirSync(workflowsDir).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
    expect(workflowFiles).toEqual(["ci.yml"]);

    const ci = fs.readFileSync(path.join(workflowsDir, "ci.yml"), "utf8");
    expect(ci).toMatch(/permissions:\s*\n\s*contents:\s*read/);
    expect(ci).not.toMatch(/contents:\s*write/);
    expect(ci).not.toMatch(/gh pr merge/);
    expect(ci).not.toMatch(/pull-requests:\s*write/);
  });
});
