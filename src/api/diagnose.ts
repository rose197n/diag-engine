import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readPageFromUrl } from "../services/PageReader.js";
import {
  DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION,
  runRecommendedSequenceEngine,
} from "../services/RecommendedSequenceEngine.js";
import type { RecommendedSequenceOutput } from "../contracts/RecommendedSequenceOutput.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { fetchPublicPage, PublicPageFetchError, UnsafePageUrlError, validatePublicPageUrl } from "./publicPageFetch.js";

const MAX_REQUEST_BYTES = 16 * 1024;

interface RequestFailure {
  status: number;
  code: string;
  message: string;
}

export interface DiagnoseServerOptions {
  allowedOrigins?: readonly string[];
  loadPage?: (url: string) => Promise<PageDocument>;
  diagnose?: (page: PageDocument) => RecommendedSequenceOutput;
}

function configuredOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(",").map((origin) => origin.trim()).filter(Boolean))];
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const encoded = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(encoded),
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  response.end(encoded);
}

function requestFailure(response: ServerResponse, failure: RequestFailure): void {
  sendJson(response, failure.status, { error: { code: failure.code, message: failure.message } });
}

function setCors(response: ServerResponse, origin: string | undefined, allowedOrigins: Set<string>): boolean {
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) return false;
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  return true;
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw { status: 415, code: "unsupported_media_type", message: "Content-Type must be application/json." } satisfies RequestFailure;
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    length += chunk.length;
    if (length > MAX_REQUEST_BYTES) {
      throw { status: 413, code: "request_too_large", message: "Request body exceeds the allowed size." } satisfies RequestFailure;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw { status: 400, code: "invalid_json", message: "Request body must be valid JSON." } satisfies RequestFailure;
  }
}

function validateRequestBody(value: unknown): string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw { status: 400, code: "invalid_request", message: "Request body must be an object containing only url." } satisfies RequestFailure;
  }
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => key !== "url")) {
    throw { status: 400, code: "invalid_request", message: "Request body may contain only url." } satisfies RequestFailure;
  }
  if (typeof body.url !== "string" || body.url.length === 0) {
    throw { status: 400, code: "missing_url", message: "A non-empty url is required." } satisfies RequestFailure;
  }
  try {
    return validatePublicPageUrl(body.url).href;
  } catch (error) {
    if (error instanceof UnsafePageUrlError) {
      throw { status: 400, code: "invalid_url", message: error.message } satisfies RequestFailure;
    }
    throw error;
  }
}

export function createDiagnoseServer(options: DiagnoseServerOptions = {}): Server {
  const allowedOrigins = new Set(options.allowedOrigins ?? configuredOrigins(process.env.DIAG_ALLOWED_ORIGINS));
  const loadPage = options.loadPage ?? ((url: string) => readPageFromUrl(url, { fetchImpl: fetchPublicPage }));
  const diagnose = options.diagnose ?? ((page: PageDocument) =>
    runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION));

  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (!setCors(response, origin, allowedOrigins)) {
      requestFailure(response, { status: 403, code: "origin_not_allowed", message: "Request origin is not allowed." });
      return;
    }

    let path: string;
    try {
      path = new URL(request.url ?? "/", "http://localhost").pathname;
    } catch {
      requestFailure(response, { status: 400, code: "invalid_request_target", message: "Request target is malformed." });
      return;
    }

    if (request.method === "GET" && path === "/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (request.method === "OPTIONS" && path === "/api/diagnose") {
      response.writeHead(204, {
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "Content-Type",
        "access-control-max-age": "600",
      });
      response.end();
      return;
    }

    if (path !== "/api/diagnose") {
      requestFailure(response, { status: 404, code: "not_found", message: "Route not found." });
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("allow", "POST, OPTIONS");
      requestFailure(response, { status: 405, code: "method_not_allowed", message: "Method not allowed." });
      return;
    }

    let url: string;
    try {
      url = validateRequestBody(await readJsonBody(request));
    } catch (error) {
      if (typeof error === "object" && error !== null && "status" in error && "code" in error && "message" in error) {
        requestFailure(response, error as RequestFailure);
      } else {
        requestFailure(response, { status: 500, code: "internal_error", message: "Request could not be processed." });
      }
      return;
    }

    try {
      const page = await loadPage(url);
      const output = diagnose(page);
      sendJson(response, 200, output);
    } catch (error) {
      if (error instanceof UnsafePageUrlError) {
        requestFailure(response, { status: 400, code: "invalid_url", message: error.message });
      } else if (error instanceof PublicPageFetchError) {
        console.error("Public page fetch failed:", error);
        console.error("Cause:", error.cause);
        requestFailure(response, { status: 502, code: "upstream_fetch_failed", message: "The requested page could not be fetched safely." });
      } else {
        requestFailure(response, { status: 500, code: "internal_error", message: "Diagnosis could not be completed." });
      }
    }
  });
}
