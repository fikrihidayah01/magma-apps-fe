import axios, {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from "axios";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";

export const VALID_TOKEN = "abcDEF0123456789_abcDEF0123456789_abcDEF012";
export const EXPECTED_NO_STORE = NO_STORE_HEADERS["Cache-Control"];

export interface RecordedAxiosCall {
  method: string;
  url: string;
  baseURL?: string;
  headers: Record<string, string>;
  params?: Record<string, unknown>;
  data?: unknown;
}

export interface MockAdapterResponse {
  status: number;
  statusText: string;
  headers: Record<string, unknown> | AxiosHeaders;
  data: unknown;
}

export type MockAdapterFn = (
  config: InternalAxiosRequestConfig,
  recorded: RecordedAxiosCall[]
) => Promise<MockAdapterResponse>;

function normalizeRequestHeaders(
  headers: InternalAxiosRequestConfig["headers"]
): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!headers) return normalized;

  const rawEntries =
    typeof headers.toJSON === "function"
      ? Object.entries(headers.toJSON())
      : Object.entries(headers as Record<string, unknown>);

  for (const [k, v] of rawEntries) {
    if (typeof v === "string") {
      normalized[k.toLowerCase()] = v;
    }
  }
  return normalized;
}

function parseRequestBody(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

export async function withEnvAndAxiosAdapter(
  envOverrides: Record<string, string | undefined>,
  adapterFn: MockAdapterFn | null,
  run: (recorded: RecordedAxiosCall[]) => Promise<void>
): Promise<void> {
  const prevEnv: Record<string, string | undefined> = {};
  for (const key of Object.keys(envOverrides)) {
    prevEnv[key] = process.env[key];
    const nextVal = envOverrides[key];
    if (nextVal === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = nextVal;
    }
  }

  const prevAdapter = axios.defaults.adapter;
  const recorded: RecordedAxiosCall[] = [];

  if (adapterFn) {
    axios.defaults.adapter = async (config) => {
      recorded.push({
        method: (config.method ?? "get").toUpperCase(),
        url: config.url ?? "",
        baseURL: config.baseURL,
        headers: normalizeRequestHeaders(config.headers),
        params: config.params as Record<string, unknown> | undefined,
        data: parseRequestBody(config.data),
      });

      const res = await adapterFn(config, recorded);
      if (res.status >= 400) {
        throw new AxiosError(
          `Request failed with status code ${res.status}`,
          "ERR_BAD_REQUEST",
          config,
          undefined,
          {
            status: res.status,
            statusText: res.statusText,
            headers: res.headers as Record<string, string>,
            config,
            data: res.data,
          }
        );
      }

      return {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers as Record<string, string>,
        config,
        data: res.data,
      };
    };
  }

  try {
    await run(recorded);
  } finally {
    axios.defaults.adapter = prevAdapter;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

export function getSetCookies(res: Response): string[] {
  const withGetSetCookie = res.headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof withGetSetCookie.getSetCookie === "function") {
    return withGetSetCookie.getSetCookie();
  }
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}
