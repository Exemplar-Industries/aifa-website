// Looks for key-shaped strings in built site files before they are deployed.
// A secret inside a deployed JavaScript bundle is not caught by GitHub secret scanning,
// so this runs on the build output (checklist X31-style prevention, Fix List item M4).
// Findings never include the matched value, only the rule name, file and a short masked tail.
import fs from "fs";
import path from "path";

export type BundleFinding = { rule: string; file: string; line: number; sample: string };

type Rule = { name: string; re: RegExp };

const RULES: Rule[] = [
  { name: "stripe-secret-or-restricted-key", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { name: "stripe-webhook-secret", re: /\bwhsec_[A-Za-z0-9]{20,}\b/g },
  { name: "aws-access-key-id", re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { name: "github-token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/g },
  { name: "slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "slack-webhook", re: /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g },
  { name: "private-key-block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/g },
  { name: "n8n-webhook-url", re: /https?:\/\/[A-Za-z0-9.-]*n8n\.cloud\/webhook(?:-test)?\/[A-Za-z0-9/_-]{8,}/g },
  { name: "zapier-hook-url", re: /hooks\.zapier\.com\/hooks\/catch\/[0-9]+\/[A-Za-z0-9]+/g },
  { name: "sendgrid-key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g },
  { name: "openai-style-key", re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/g },
  { name: "anthropic-key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
];

const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

function mask(value: string): string {
  return `${value.slice(0, 4)}...(${value.length} chars)`;
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function jwtRole(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    const json = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof json?.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

export function scanText(text: string, file: string): BundleFinding[] {
  const findings: BundleFinding[] = [];
  for (const rule of RULES) {
    for (const match of Array.from(text.matchAll(rule.re))) {
      findings.push({ rule: rule.name, file, line: lineOf(text, match.index ?? 0), sample: mask(match[0]) });
    }
  }
  // Supabase anon keys are public by design; any other role (service_role, supabase_admin, postgres) is not.
  for (const match of Array.from(text.matchAll(JWT_RE))) {
    const role = jwtRole(match[0]);
    if (role && role !== "anon" && role !== "authenticated") {
      findings.push({ rule: `jwt-role-${role}`, file, line: lineOf(text, match.index ?? 0), sample: mask(match[0]) });
    }
  }
  return findings;
}

const TEXT_EXT = new Set([".js", ".mjs", ".cjs", ".css", ".html", ".json", ".txt", ".map", ".xml", ".svg", ".webmanifest"]);

export function scanDirectory(dir: string): { files: number; findings: BundleFinding[] } {
  const findings: BundleFinding[] = [];
  let files = 0;
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (TEXT_EXT.has(path.extname(entry.name).toLowerCase())) {
        files += 1;
        findings.push(...scanText(fs.readFileSync(full, "utf8"), path.relative(dir, full)));
      }
    }
  };
  walk(dir);
  return { files, findings };
}
