import { randomUUID } from "node:crypto";
import type { AxiosInstance } from "axios";
import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  feToBackendCategory,
  type BackendBroadcastPreview,
  type BroadcastPreviewBffRequest,
  type BroadcastPreviewFilter,
} from "@/lib/api/broadcastBackendSchemas";
import {
  getBroadcastBatchByClientRequestId,
  getBroadcastBatchById,
  isBatchAccessible,
} from "@/lib/api/broadcastStore";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  HttpSmsClientError,
  HttpSmsGuardError,
  type HttpSmsHttpClient,
} from "@/lib/api/external/httpsms";
import { isBackendConfigured } from "@/lib/api/server";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import {
  getLiveOperatorToken,
  getOperatorSession,
  verifyLiveOperatorSession,
} from "@/lib/auth/session";
import { OPERATIONAL_MEMBERS } from "@/lib/data/operatorDataset";
import { computeSmsSegments, haversineDistanceKm } from "@/lib/geo/hazardMath";
import type {
  BroadcastBatchRecord,
  BroadcastRecipientOutcome,
  OperatorSession,
  SmsDeliveryState,
} from "@/types/cuak";

export { NO_STORE_HEADERS };
export const MASKED_SMOKE_TEST_PHONE = "+62 857-****-8317";

export interface BroadcastRouteDeps {
  getSession?: (request?: Request) => Promise<OperatorSession | null>;
  getLiveToken?: (request?: Request) => Promise<string | null>;
  backendClient?: AxiosInstance;
  httpSmsClient?: HttpSmsHttpClient;
  senderNumber?: string;
}

export function errorJson(
  status: number,
  msg: string,
  extra?: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers = extraHeaders ? { ...NO_STORE_HEADERS, ...extraHeaders } : NO_STORE_HEADERS;
  return NextResponse.json({ error: msg, message: msg, ...extra }, { status, headers });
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
      return { response: errorJson(503, "Layanan verifikasi sesi backend sedang tidak tersedia.") };
    }
    if (result.status === "unauthenticated") {
      return { response: errorJson(401, "Sesi operator tidak aktif atau belum login.") };
    }
    session = result.session;
  } else {
    session = await getOperatorSession(request);
  }

  if (!session) return { response: errorJson(401, "Sesi operator tidak aktif atau belum login.") };
  if (session.role !== "operator") {
    return { response: errorJson(403, "Akses ditolak: hanya akun operator resmi yang berwenang.") };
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
    return errorJson(403, error instanceof OriginGuardError ? error.message : "Origin permintaan tidak diizinkan.");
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
    return { response: errorJson(validationStatus, parsed.error.issues[0]?.message ?? fallbackValidationMsg) };
  }
  return { data: parsed.data };
}

export function findAccessibleBatch(
  batchId: string,
  session: OperatorSession
): { batch: BroadcastBatchRecord } | { response: NextResponse } {
  const batch = getBroadcastBatchById(batchId);
  if (!batch) return { response: errorJson(404, "Batch broadcast tidak ditemukan.") };
  if (!isBatchAccessible(batch, session)) {
    return { response: errorJson(403, "Batch broadcast berada di luar cakupan izin operator.") };
  }
  return { batch };
}

export function computeSummary(recipients: BroadcastRecipientOutcome[]): Record<SmsDeliveryState, number> {
  const summary: Record<SmsDeliveryState, number> = { accepted: 0, sent: 0, delivered: 0, failed: 0, unknown: 0 };
  for (const r of recipients) summary[r.state] += 1;
  return summary;
}

export function buildBatchId(prefix: "BATCH-SIM" | "BATCH-LIVE"): string {
  return `${prefix}-${String(Date.now()).slice(-4)}-${randomUUID().slice(0, 4).toUpperCase()}`;
}

export function mapHttpSmsErrorResponse(error: unknown): NextResponse {
  if (error instanceof HttpSmsGuardError) return errorJson(403, error.message, { code: error.code });
  if (error instanceof HttpSmsClientError) return errorJson(error.status, error.message);
  return errorJson(502, "Terjadi gangguan saat menghubungi gateway httpSMS.");
}

export function resolveLiveTargetPhone(recipient: BroadcastRecipientOutcome): string {
  return recipient.maskedPhone === MASKED_SMOKE_TEST_PHONE ? ALLOWLISTED_SMOKE_TEST_NUMBER : recipient.maskedPhone;
}

export function findIdempotentBatchResponse(
  clientRequestId: string | undefined,
  session: OperatorSession,
  forbiddenMessage: string
): NextResponse | null {
  if (!clientRequestId) return null;
  const existing = getBroadcastBatchByClientRequestId(clientRequestId);
  if (!existing) return null;
  if (!isBatchAccessible(existing, session)) return errorJson(403, forbiddenMessage);
  return okJson({ batch: existing }, 200);
}

export function cleanFilterPayload(filter: BroadcastPreviewFilter): BroadcastPreviewFilter {
  const cleaned: BroadcastPreviewFilter = {};
  if (filter.city_id) cleaned.city_id = filter.city_id;
  if (filter.district_id) cleaned.district_id = filter.district_id;
  if (filter.center_lat !== undefined && filter.center_lng !== undefined && filter.radius_m !== undefined) {
    cleaned.center_lat = filter.center_lat;
    cleaned.center_lng = filter.center_lng;
    cleaned.radius_m = filter.radius_m;
  }
  if (filter.context_id) cleaned.context_id = filter.context_id;
  return cleaned;
}

export function buildSimulationPreview(
  input: BroadcastPreviewBffRequest,
  strippedMessage: string,
  session: OperatorSession
): BackendBroadcastPreview {
  const filter = cleanFilterPayload(input.filter);
  const candidates = OPERATIONAL_MEMBERS.filter((m) => {
    if (!m.location.kabupatenId || !session.allowedKabupatenIds.includes(m.location.kabupatenId)) return false;
    if (filter.city_id && m.location.kabupatenId !== filter.city_id) return false;
    if (filter.district_id && m.location.kecamatanId !== filter.district_id) return false;
    if (filter.center_lat !== undefined && filter.center_lng !== undefined && filter.radius_m !== undefined) {
      if (m.location.latitude === null || m.location.longitude === null) return false;
      if (haversineDistanceKm(filter.center_lat, filter.center_lng, m.location.latitude, m.location.longitude) * 1000 > filter.radius_m) {
        return false;
      }
    }
    return true;
  });

  const seenPhones = new Set<string>();
  const maskedNumbers: string[] = [];
  let freshUsers = 0, eligibleUsers = 0, staleGps = 0, noConsent = 0, missingPhone = 0, duplicatePhone = 0;

  for (const m of candidates) {
    if (m.location.freshness !== "current") { staleGps += 1; continue; }
    freshUsers += 1;
    if (!m.hasSmsConsent) { noConsent += 1; continue; }
    if (!m.maskedPhone) { missingPhone += 1; continue; }
    eligibleUsers += 1;
    if (seenPhones.has(m.maskedPhone)) { duplicatePhone += 1; continue; }
    seenPhones.add(m.maskedPhone);
    maskedNumbers.push(m.maskedPhone);
  }

  const prefixed = `[SIMULASI CUAK] ${strippedMessage}`;
  return {
    preview_id: `sim-preview-${randomUUID()}`,
    mode: "simulation",
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    category: feToBackendCategory(input.category),
    message: prefixed,
    candidates: candidates.length,
    fresh_users: freshUsers,
    eligible_users: eligibleUsers,
    unique_numbers: maskedNumbers.length,
    masked_numbers: maskedNumbers,
    exclusions: { stale_gps: staleGps, no_sms_consent: noConsent, missing_phone: missingPhone, invalid_phone: 0, duplicate_phone: duplicatePhone },
    encoding: /^[\x20-\x7E\r\n]*$/.test(prefixed) ? "GSM-7" : "UCS-2",
    segments_per_sms: computeSmsSegments(prefixed),
  };
}
