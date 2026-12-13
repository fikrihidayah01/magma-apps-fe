import type { AxiosInstance } from "axios";
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { BroadcastPreviewFilter } from "@/lib/api/broadcastBackendSchemas";
import { isBackendConfigured } from "@/lib/api/server";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import {
  getLiveOperatorToken,
  verifyLiveOperatorSession,
} from "@/lib/auth/session";
import type {
  BroadcastRecipientOutcome,
  OperatorSession,
  SmsDeliveryState,
} from "@/types/cuak";

export { NO_STORE_HEADERS };

export interface BroadcastRouteDeps {
  getSession?: (request?: Request) => Promise<OperatorSession | null>;
  getLiveToken?: (request?: Request) => Promise<string | null>;
  backendClient?: AxiosInstance;
}

export function errorJson(
  status: number,
  msg: string,
  extra?: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers = extraHeaders
    ? { ...NO_STORE_HEADERS, ...extraHeaders }
    : NO_STORE_HEADERS;
  return NextResponse.json(
    { error: msg, message: msg, ...extra },
    { status, headers }
  );
}

export function okJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE_HEADERS });
}

export async function authorizeOperator(
  deps?: BroadcastRouteDeps,
  request?: Request
): Promise<{ session: OperatorSession } | { response: NextResponse }> {
  let session: OperatorSession | null = null;
  if (deps?.getSession) {
    session = await deps.getSession(request);
  } else if (isBackendConfigured()) {
    const result = await verifyLiveOperatorSession({ request });
    if (result.status === "unavailable") {
      return {
        response: errorJson(
          503,
          "Layanan verifikasi sesi backend sedang tidak tersedia."
        ),
      };
    }
    if (result.status === "unauthenticated") {
      return {
        response: errorJson(401, "Sesi operator tidak aktif atau belum login."),
      };
    }
    session = result.session;
  } else {
    return {
      response: errorJson(503, "Layanan backend belum dikonfigurasi."),
    };
  }

  if (!session) {
    return {
      response: errorJson(401, "Sesi operator tidak aktif atau belum login."),
    };
  }
  if (session.role !== "operator") {
    return {
      response: errorJson(
        403,
        "Akses ditolak: hanya akun operator resmi yang berwenang."
      ),
    };
  }
  return { session };
}

export async function resolveLiveToken(
  request: Request | undefined,
  deps?: BroadcastRouteDeps
): Promise<string | null> {
  const raw = await (deps?.getLiveToken ?? getLiveOperatorToken)(request);
  return raw?.trim() ? raw.trim() : null;
}

export function checkSameOrigin(request: Request): NextResponse | null {
  try {
    assertSameOrigin(request);
    return null;
  } catch (error: unknown) {
    return errorJson(
      403,
      error instanceof OriginGuardError
        ? error.message
        : "Origin permintaan tidak diizinkan."
    );
  }
}

export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  invalidJsonMsg: string,
  fallbackValidationMsg: string,
  validationStatus = 400
): Promise<{ data: T } | { response: NextResponse }> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return { response: errorJson(400, invalidJsonMsg) };
  }
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      response: errorJson(
        validationStatus,
        parsed.error.issues[0]?.message ?? fallbackValidationMsg
      ),
    };
  }
  return { data: parsed.data };
}

export function computeSummary(
  recipients: BroadcastRecipientOutcome[]
): Record<SmsDeliveryState, number> {
  const summary: Record<SmsDeliveryState, number> = {
    accepted: 0,
    sent: 0,
    delivered: 0,
    failed: 0,
    unknown: 0,
  };
  for (const r of recipients) summary[r.state] += 1;
  return summary;
}

export function cleanFilterPayload(
  filter: BroadcastPreviewFilter
): BroadcastPreviewFilter {
  const cleaned: BroadcastPreviewFilter = {};
  if (filter.city_id) cleaned.city_id = filter.city_id;
  if (filter.district_id) cleaned.district_id = filter.district_id;
  if (
    filter.center_lat !== undefined &&
    filter.center_lng !== undefined &&
    filter.radius_m !== undefined
  ) {
    cleaned.center_lat = filter.center_lat;
    cleaned.center_lng = filter.center_lng;
    cleaned.radius_m = filter.radius_m;
  }
  if (filter.context_id) cleaned.context_id = filter.context_id;
  return cleaned;
}
