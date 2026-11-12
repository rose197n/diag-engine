import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";

import type { PageDocument } from "../domain/page/PageDocument.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "../services/RecommendedSequenceEngine.js";
import { createDiagnoseServer } from "./diagnose.js";
import { fetchPublicPage, PublicPageFetchError, validatePublicPageUrl } from "./publicPageFetch.js";

function page(contents: string[], title = "API fixture"): PageDocument {
  const sections = contents.map((content, index) => ({ index: index + 1, content }));
  const text = contents.join(" ");
  return {
    title,
    text,
    sections,
    coverage: "full",
    wordCount: text.trim().split(/\s+/).length,
    errors: [],
  };
}

const validPage = page([
  "You post each week. Nobody buys.",
  "Our product provides an organized platform for your workflow.",
  "Another month costs 12 hours.",
  "If you wait, the pipeline keeps getting worse.",
  "We use a 3-step framework that maps the problem to the fix.",
  "One founder grew from $0 to $24k in 90 days.",
  "The program is $1,497 and one new client covers the price.",
  "Book a strategy call now.",
  "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
]);

const reviewPage = page([
  "You struggle to find buyers. Only 8 members.",
  "Another month costs 12 hours.",
  "If you wait, the pipeline keeps getting worse.",
  "We use a 3-step framework that maps the problem to the fix.",
  "A founder grew from $0 to $24k in 90 days.",
  "The program is $1,497 and one new client covers the price.",
  "Book a strategy call now.",
  "After booking, you will receive a confirmation.",
]);

async function withServer<T>(
  options: Parameters<typeof createDiagnoseServer>[0],
  run: (baseUrl: string) => Promise<T>,
): Promise<T> {
  const server = createDiagnoseServer(options);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

async function post(baseUrl: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}/api/diagnose`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

test("A valid POST reaches the existing production engine and returns Part 8 JSON", async () => {
  let loadedUrl = "";
  let engineCalls = 0;
  const output = await withServer({
    loadPage: async (url) => { loadedUrl = url; return validPage; },
    diagnose: (document) => {
      engineCalls += 1;
      return runRecommendedSequenceEngine(document, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    },
  }, async (baseUrl) => {
    const response = await post(baseUrl, { url: "https://example.com/landing" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    return response.json();
  });

  assert.equal(loadedUrl, "https://example.com/landing");
  assert.equal(engineCalls, 1);
  assert.deepEqual(Object.keys(output), [
    "engine_version", "config_version", "input_hash", "status", "current_sequence", "breaks", "root",
    "recommended_sequence", "changes", "resulting_path", "collect", "verification", "briefs", "review_reasons", "disabled_dropped",
  ]);
});

test("B missing URL returns a structured 4xx response", async () => {
  await withServer({ loadPage: async () => validPage }, async (baseUrl) => {
    const response = await post(baseUrl, {});
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: { code: "missing_url", message: "A non-empty url is required." },
    });
  });
});

test("C malformed or unsupported URL returns a structured client error", async () => {
  await withServer({ loadPage: async () => validPage }, async (baseUrl) => {
    for (const url of ["not a url", "http://example.com", "https://user:pass@example.com"]) {
      const response = await post(baseUrl, { url });
      assert.equal(response.status, 400);
      assert.equal((await response.json() as { error: { code: string } }).error.code, "invalid_url");
    }
  });
});

test("D engine needs_review output is preserved with HTTP success transport", async () => {
  await withServer({ loadPage: async () => reviewPage }, async (baseUrl) => {
    const response = await post(baseUrl, { url: "https://example.com/review" });
    assert.equal(response.status, 200);
    const output = await response.json() as { status: string; breaks: Array<{ rule_id: string; status: string }> };
    assert.equal(output.status, "needs_review");
    assert.ok(output.breaks.some((item) => item.rule_id === "6D" && item.status === "possible"));
  });
});

test("E unexpected engine exceptions return generic 5xx without a stack trace", async () => {
  await withServer({
    loadPage: async () => validPage,
    diagnose: () => { throw new Error("sensitive internal detail"); },
  }, async (baseUrl) => {
    const response = await post(baseUrl, { url: "https://example.com/error" });
    assert.equal(response.status, 500);
    const body = await response.text();
    assert.ok(body.includes("internal_error"));
    assert.equal(body.includes("sensitive internal detail"), false);
    assert.equal(body.includes("stack"), false);
  });
});

test("upstream TLS/network failures are surfaced as 502 without internal details", async () => {
  await withServer({
    loadPage: async () => { throw new PublicPageFetchError("private DNS detail"); },
  }, async (baseUrl) => {
    const response = await post(baseUrl, { url: "https://example.com/fetch-error" });
    assert.equal(response.status, 502);
    const body = await response.text();
    assert.ok(body.includes("upstream_fetch_failed"));
    assert.equal(body.includes("private DNS detail"), false);
  });
});

test("malformed JSON and oversized bodies are client errors", async () => {
  await withServer({ loadPage: async () => validPage }, async (baseUrl) => {
    const malformed = await fetch(`${baseUrl}/api/diagnose`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{broken",
    });
    assert.equal(malformed.status, 400);

    const oversized = await fetch(`${baseUrl}/api/diagnose`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: `https://example.com/${"x".repeat(20_000)}` }),
    });
    assert.equal(oversized.status, 413);
  });
});

test("F successful response preserves the complete Part 8 fields", async () => {
  await withServer({ loadPage: async () => validPage }, async (baseUrl) => {
    const response = await post(baseUrl, { url: "https://example.com/shape" });
    const output = await response.json() as Record<string, unknown>;
    for (const key of [
      "engine_version", "config_version", "input_hash", "status", "current_sequence", "breaks", "root",
      "recommended_sequence", "changes", "resulting_path", "collect", "verification", "briefs", "review_reasons", "disabled_dropped",
    ]) assert.ok(Object.hasOwn(output, key), `Missing Part 8 key ${key}`);
  });
});

test("G repeated identical requests return structurally identical output", async () => {
  await withServer({ loadPage: async () => validPage }, async (baseUrl) => {
    const first = await post(baseUrl, { url: "https://example.com/replay" });
    const second = await post(baseUrl, { url: "https://example.com/replay" });
    assert.deepEqual(await first.json(), await second.json());
  });
});

test("H health endpoint and exact-origin CORS preflight work", async () => {
  await withServer({ allowedOrigins: ["https://site.framer.app"] }, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });

    const preflight = await fetch(`${baseUrl}/api/diagnose`, {
      method: "OPTIONS",
      headers: { origin: "https://site.framer.app", "access-control-request-method": "POST" },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "https://site.framer.app");

    const denied = await fetch(`${baseUrl}/api/diagnose`, {
      method: "OPTIONS",
      headers: { origin: "https://untrusted.example", "access-control-request-method": "POST" },
    });
    assert.equal(denied.status, 403);
  });
});

test("URL fetch boundary rejects local/private targets before making a request", async () => {
  assert.throws(() => validatePublicPageUrl("http://example.com"), /Only HTTPS/);
  assert.throws(() => validatePublicPageUrl("https://127.0.0.1"), /public DNS hostname/);
  assert.throws(() => validatePublicPageUrl("https://localhost"), /public DNS hostname/);
  await assert.rejects(() => fetchPublicPage("https://127.0.0.1"), /public DNS hostname/);
});
