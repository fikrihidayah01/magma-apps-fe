import axios, { type AxiosInstance, type Method } from "axios";
import {
  extractCookieValue,
  extractSetCookieToken,
  type ExtractedSetCookie,
} from "@/lib/auth/cookieHeader";

export {
  extractCookieValue,
  extractSetCookieToken,
  type ExtractedSetCookie,
};

export const BACKEND_SESSION_COOKIE_NAME = "cuak_operator";
export const BE_SESSION_COOKIE_NAME = BACKEND_SESSION_COOKIE_NAME;

const DEFAULT_BACKEND_TIMEOUT_MS = 10_000;

export interface BackendErrorOptions {
  code?: number;
  requestId?: string;
  retryAfter?: string;
}

export class BackendApiError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly requestId?: string;
  readonly retryAfter?: string;

  constructor(status: number, message: string, options?: BackendErrorOptions) {
    super(message);
    this.name = "BackendApiError";
    this.status = status;
    this.code = options?.code;
    this.requestId = options?.requestId;
    this.retryAfter = options?.retryAfter;
  }
}

export function isBackendConfigured(): boolean {
  return (process.env.BACKEND_API_URL ?? "").trim().length > 0;
}

export function getBackendBaseUrl(): string {
  const raw = (process.env.BACKEND_API_URL ?? "").trim();
  if (!raw) {
    throw new BackendApiError(503, "Layanan backend belum dikonfigurasi.");
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new BackendApiError(
      503,
      "Konfigurasi URL layanan backend tidak valid."
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new BackendApiError(
      503,
      "Konfigurasi protokol URL layanan backend tidak valid."
    );
  }

  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    throw new BackendApiError(
      503,
      "URL layanan backend wajib menggunakan HTTPS pada mode produksi."
    );
  }

  if (
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    throw new BackendApiError(
      503,
      "Konfigurasi URL layanan backend tidak valid."
    );
  }

  const pathname = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${pathname}`;
}

function validateOriginString(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new BackendApiError(500, "Konfigurasi origin operator tidak valid.");
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    (parsed.pathname !== "/" && parsed.pathname !== "")
  ) {
    throw new BackendApiError(500, "Konfigurasi origin operator tidak valid.");
  }

  return parsed.origin;
}

function tryParseOriginUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username !== "" ||
      parsed.password !== ""
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveBackendOrigin(request?: Request): string {
  const configured = (process.env.OPERATOR_WEB_ORIGIN ?? "").trim();
  if (configured.length > 0) {
    return validateOriginString(configured);
  }

  if (request) {
    const directOrigin = tryParseOriginUrl(request.headers.get("origin"));
    if (directOrigin) {
      return directOrigin;
    }

    const rawHost =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.split(",")[0]?.trim() ||
      "";
    if (rawHost.length > 0) {
      let fallbackProto = "http";
      try {
        const reqUrl = new URL(request.url);
        fallbackProto = reqUrl.protocol === "https:" ? "https" : "http";
      } catch {
        fallbackProto = "http";
      }
      const rawProto =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
        fallbackProto;
      const proto = rawProto === "https" ? "https" : "http";
      const derived = tryParseOriginUrl(`${proto}://${rawHost}`);
      if (derived) {
        return derived;
      }
    }

    const requestOrigin = tryParseOriginUrl(request.url);
    if (requestOrigin) {
      return requestOrigin;
    }
  }

  return new URL(getBackendBaseUrl()).origin;
}

export function createBackendClient(): AxiosInstance {
  return axios.create({
    baseURL: getBackendBaseUrl(),
    timeout: DEFAULT_BACKEND_TIMEOUT_MS,
    headers: {
      Accept: "application/json",
    },
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function unwrapBackendEnvelope<T>(data: unknown): T {
  if (!isPlainRecord(data) || !("payload" in data) || data.payload === undefined) {
    throw new BackendApiError(502, "Respons layanan backend tidak valid.");
  }

  if (
    "request_id" in data &&
    data.request_id !== undefined &&
    typeof data.request_id !== "string"
  ) {
    throw new BackendApiError(502, "Respons layanan backend tidak valid.");
  }

  return data.payload as T;
}

function isSafeErrorText(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 300) return false;

  const lower = trimmed.toLowerCase();
  const configuredUrl = (process.env.BACKEND_API_URL ?? "").trim();
  if (configuredUrl) {
    if (lower.includes(configuredUrl.toLowerCase())) return false;
    try {
      const { host, hostname } = new URL(configuredUrl);
      const lowHost = host.toLowerCase();
      const lowHostname = hostname.toLowerCase();
      if (
        (lowHost.includes(":") && lower.includes(lowHost)) ||
        (lowHostname.length >= 4 && lower.includes(lowHostname))
      ) {
        return false;
      }
    } catch {
      // Ignore unparseable BACKEND_API_URL during error sanitization
    }
  }

  return !(
    /[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ||
    lower.includes(`${BACKEND_SESSION_COOKIE_NAME}=`) ||
    /\bbearer\s+/i.test(trimmed) ||
    /\r?\n[ \t]+at /.test(trimmed) ||
    /\bgoroutine\s+\d+\b/i.test(trimmed)
  );
}

function readHeaderString(headers: unknown, key: string): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;

  const target = key.toLowerCase();
  const maybeGetter = headers as { get?: (name: string) => unknown };
  if (typeof maybeGetter.get === "function") {
    const val = maybeGetter.get(target);
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (Array.isArray(val) && typeof val[0] === "string") {
      return val[0].trim();
    }
  }

  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === target) {
      if (typeof v === "string" && v.trim().length > 0) return v.trim();
      if (Array.isArray(v) && typeof v[0] === "string") return v[0].trim();
    }
  }

  return undefined;
}

export function normalizeBackendError(
  error: unknown,
  fallbackMessage = "Layanan backend gagal memproses permintaan."
): BackendApiError {
  if (error instanceof BackendApiError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    if (
      error.code === "ECONNABORTED" ||
      error.code === "ETIMEDOUT" ||
      error.code === "ECONNREFUSED" ||
      error.code === "ENOTFOUND" ||
      error.code === "EAI_AGAIN" ||
      !error.response
    ) {
      return new BackendApiError(
        503,
        "Layanan backend tidak tersedia atau waktu tunggu habis."
      );
    }

    const status = error.response.status;
    const retryAfter = readHeaderString(error.response.headers, "retry-after");
    const responseData = error.response.data;

    let requestId: string | undefined;
    let beCode: number | undefined;
    let beMessage: string | undefined;

    if (isPlainRecord(responseData)) {
      if (typeof responseData.request_id === "string") {
        requestId = responseData.request_id;
      }
      const payload = responseData.payload;
      if (isPlainRecord(payload) && isPlainRecord(payload.error)) {
        if (typeof payload.error.code === "number") {
          beCode = payload.error.code;
        }
        if (typeof payload.error.message === "string") {
          beMessage = payload.error.message;
        }
      } else if (typeof responseData.message === "string") {
        beMessage = responseData.message;
      }
    }

    if (status >= 500) {
      return new BackendApiError(
        status === 503 ? 503 : 502,
        status === 503
          ? "Layanan backend sedang tidak tersedia."
          : fallbackMessage,
        { code: beCode, requestId, retryAfter }
      );
    }

    const safeMessage =
      beMessage && isSafeErrorText(beMessage) ? beMessage.trim() : fallbackMessage;

    return new BackendApiError(status, safeMessage, {
      code: beCode,
      requestId,
      retryAfter,
    });
  }

  return new BackendApiError(500, fallbackMessage);
}

export interface BackendRequestOptions {
  method: Extract<Method, "GET" | "POST" | "PUT" | "PATCH" | "DELETE">;
  path: string;
  data?: unknown;
  params?: Record<string, string | number | boolean | undefined>;
  operatorToken?: string;
  origin?: string;
  idempotencyKey?: string;
  fallbackMessage?: string;
  client?: AxiosInstance;
}

export interface BackendResponseEnvelope<T> {
  payload: T;
  headers: unknown;
  status: number;
  requestId?: string;
}

export async function backendRequest<T>(
  options: BackendRequestOptions
): Promise<BackendResponseEnvelope<T>> {
  const client = options.client ?? createBackendClient();
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.operatorToken) {
    headers.Cookie = `${BACKEND_SESSION_COOKIE_NAME}=${options.operatorToken}`;
  }
  if (options.origin) {
    headers.Origin = options.origin;
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.data !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await client.request({
      method: options.method,
      url: options.path,
      data: options.data,
      params: options.params,
      headers,
    });

    const payload = unwrapBackendEnvelope<T>(response.data);
    const requestId =
      isPlainRecord(response.data) && typeof response.data.request_id === "string"
        ? response.data.request_id
        : undefined;

    return {
      payload,
      headers: response.headers,
      status: response.status,
      requestId,
    };
  } catch (error: unknown) {
    throw normalizeBackendError(error, options.fallbackMessage);
  }
}
