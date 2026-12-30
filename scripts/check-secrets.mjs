#!/usr/bin/env node
/**
 * Fail the build when a secret would ship to the browser.
 *
 * Two checks, both against the `next build` output:
 *
 *   1. CLIENT BUNDLES (`.next/static`): must not contain the *name* of any
 *      server-only environment variable (a name in client JS means some
 *      client code tried to read it), nor generic credential patterns.
 *   2. WHOLE BUILD (`.next`): must not contain the *value* of any secret
 *      from `.env.local` / `.env` / the current process (edge bundles inline
 *      env vars at build time, so a value anywhere in the output is a leak).
 *
 * Public variables (NEXT_PUBLIC_*) are exempt by design.
 *
 * Run automatically by `npm run build`, or directly:
 *   npm run check:secrets
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD_DIR = path.join(ROOT, ".next");

/** Server-only variables that must never appear in client bundles. */
export const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "IMAGEKIT_PRIVATE_KEY",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "CASHFREE_CLIENT_ID",
  "CASHFREE_CLIENT_SECRET",
  "CASHFREE_WEBHOOK_SECRET",
  "CRON_SECRET",
  "SHIPROCKET_EMAIL",
  "SHIPROCKET_PASSWORD",
  "SHIPROCKET_WEBHOOK_TOKEN",
  "SENTRY_DSN",
];

/** Generic credential shapes that should never appear anywhere. */
const SECRET_PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]{8,}/,
  /whsec_[A-Za-z0-9_-]{8,}/,
  /sk_(?:live|test)_[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const MIN_VALUE_LENGTH = 8;
const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Parses KEY=VALUE lines from an env file (comments and blanks skipped). */
export function parseEnvFile(content) {
  const values = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/** Secret values currently in play: env file values + process env. */
export function collectSecretValues(names, envFiles) {
  const merged = {};
  for (const file of envFiles) {
    if (!existsSync(file)) continue;
    Object.assign(merged, parseEnvFile(readFileSync(file, "utf8")));
  }
  Object.assign(merged, process.env);

  const values = [];
  for (const name of names) {
    const value = merged[name];
    if (typeof value === "string" && value.length >= MIN_VALUE_LENGTH) {
      values.push({ name, value });
    }
  }
  return values;
}

/** Recursively lists files under `dir` (skipping huge/irrelevant ones). */
export function listFiles(dir) {
  const out = [];
  const walk = (current) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "cache") continue;
        walk(full);
      } else if (entry.isFile()) {
        const size = statSync(full).size;
        if (size <= MAX_FILE_BYTES) out.push(full);
      }
    }
  };
  walk(dir);
  return out;
}

/** Scans text for a needle; returns the line excerpt when found. */
function findOccurrence(content, needle) {
  const index = content.indexOf(needle);
  if (index === -1) return null;
  const lineStart = content.lastIndexOf("\n", index) + 1;
  const lineEnd = content.indexOf("\n", index);
  const line = content.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
  return line.trim().slice(0, 120);
}

/**
 * Runs both checks.
 * @returns {{ok: boolean, findings: string[]}}
 */
export function scanBuild({ buildDir = BUILD_DIR, secretNames = SECRET_ENV_NAMES } = {}) {
  const findings = [];

  if (!existsSync(buildDir)) {
    return {
      ok: false,
      findings: [
        `Build directory not found: ${buildDir}. Run "next build" before the secrets scan.`,
      ],
    };
  }

  const allFiles = listFiles(buildDir);
  const clientFiles = allFiles.filter((file) =>
    file.startsWith(path.join(buildDir, "static") + path.sep)
  );

  // 1. Server-only env NAMES must never reach client bundles.
  for (const file of clientFiles) {
    const content = readFileSync(file, "utf8");
    for (const name of secretNames) {
      const hit = findOccurrence(content, name);
      if (hit) {
        findings.push(
          `CLIENT LEAK (name): ${path.relative(ROOT, file)} references ${name}: ${hit}`
        );
      }
    }
    for (const pattern of SECRET_PATTERNS) {
      const match = content.match(pattern);
      if (match) {
        findings.push(
          `CLIENT LEAK (pattern): ${path.relative(ROOT, file)} contains "${match[0].slice(0, 16)}…"`
        );
      }
    }
  }

  // 2. Secret VALUES must not appear anywhere in the build output.
  const secretValues = collectSecretValues(secretNames, [
    path.join(ROOT, ".env.local"),
    path.join(ROOT, ".env"),
    path.join(ROOT, ".env.production.local"),
  ]);

  for (const file of allFiles) {
    const content = readFileSync(file, "utf8");
    for (const { name, value } of secretValues) {
      if (content.includes(value)) {
        findings.push(
          `VALUE LEAK: ${path.relative(ROOT, file)} contains the value of ${name}`
        );
      }
    }
    for (const pattern of SECRET_PATTERNS) {
      const match = content.match(pattern);
      if (match) {
        findings.push(
          `PATTERN LEAK: ${path.relative(ROOT, file)} contains "${match[0].slice(0, 16)}…"`
        );
      }
    }
  }

  return { ok: findings.length === 0, findings };
}

function main() {
  const { ok, findings } = scanBuild();

  if (ok) {
    console.log(
      "✔ check:secrets — no server-only env names in client bundles, no secret values in the build."
    );
    return;
  }

  console.error("✖ check:secrets — potential secret exposure found:\n");
  for (const finding of findings) console.error(`  - ${finding}`);
  console.error("");
  process.exit(1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
