import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import {
  backendBroadcastBatchSchema,
  backendBroadcastConfirmBffSchema,
  backendBroadcastPreviewSchema,
  backendToFeCategory,
  broadcastPreviewBffRequestSchema,
  feToBackendCategory,
  isUuidString,
  stripLeadingSimulationPrefix,
  type BackendBroadcastBatch,
} from "@/lib/api/broadcastBackendSchemas";
import {
  authorizeOperator,
  checkSameOrigin,
  cleanFilterPayload,
  computeSummary,
  errorJson,
  okJson,
  parseBody,
  resolveLiveToken,
  type BroadcastRouteDeps,
} from "@/lib/api/broadcastRouteHelpers";
import {
  BackendApiError,
  backendRequest,
  isBackendConfigured,
  resolveBackendOrigin,
} from "@/lib/api/server";
import type {
  BroadcastBatchRecord,
  BroadcastCategory,
  BroadcastRecipientOutcome,
  OperatorSession,
  SmsDeliveryState,
} from "@/types/cuak";

interface CachedPreviewMeta {
  operatorId: string;
  internalTitle?: string;
  regionLabel?: string;
  category: BroadcastCategory;
  messageBody: string;
  isAiDraft?: boolean;
}

interface LiveBroadcastCacheState {
  previewsById: Map<string, CachedPreviewMeta>;
  batchesById: Map<string, BroadcastBatchRecord>;
  batchOwnerById: Map<string, string>;
}

const MAX_CACHE_ENTRIES = 200;
const globalForCache = globalThis as typeof globalThis & {
  __cuakLiveBroadcastCache?: LiveBroadcastCacheState;
};

function getLiveCache(): LiveBroadcastCacheState {
  if (!globalForCache.__cuakLiveBroadcastCache) {
    globalForCache.__cuakLiveBroadcastCache = {
      previewsById: new Map(),
      batchesById: new Map(),
      batchOwnerById: new Map(),
    };
  }
  return globalForCache.__cuakLiveBroadcastCache;
}

function pruneMapIfNeeded<K, V>(map: Map<K, V>): void {
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function pruneBatchCacheIfNeeded(cache: LiveBroadcastCacheState): void {
  while (cache.batchesById.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.batchesById.keys().next().value;
    if (oldest === undefined) break;
    cache.batchesById.delete(oldest);
    cache.batchOwnerById.delete(oldest);
  }
}

export function resetLiveBroadcastCacheForTest(): void {
  globalForCache.__cuakLiveBroadcastCache = {
    previewsById: new Map(),
    batchesById: new Map(),
    batchOwnerById: new Map(),
  };
}

export function listLiveBatchesForOperator(operatorId: string): BroadcastBatchRecord[] {
  const cache = getLiveCache();
  const list: BroadcastBatchRecord[] = [];
  for (const [batchId, batch] of cache.batchesById.entries()) {
    if (cache.batchOwnerById.get(batchId) === operatorId) list.push(batch);
  }
  return list.reverse();
}

function mapBeRecipientStatus(
  status: BackendBroadcastBatch["recipients"][number]["status"]
): { state: SmsDeliveryState; reason: string } {
  switch (status) {
    case "queued":
      return { state: "accepted", reason: "Masuk antrean worker broadcast backend." };
    case "simulated":
      return { state: "delivered", reason: "Simulasi pengiriman broadcast selesai di backend." };
    case "failed":
      return { state: "failed", reason: "Pengiriman batch gagal pada worker backend." };
    case "cancelled":
      return { state: "failed", reason: "Pengiriman dibatalkan oleh backend." };
    default:
      return { state: "unknown", reason: "Status pengiriman belum diketahui." };
  }
}

export function mapBackendBatchToRecord(
  beBatch: BackendBroadcastBatch,
  meta: Partial<CachedPreviewMeta> & { aiDraftConfirmed?: boolean },
  session: OperatorSession
): BroadcastBatchRecord {
  const recipients: BroadcastRecipientOutcome[] = beBatch.recipients.map((rec, index) => {
    const mapped = mapBeRecipientStatus(rec.status);
    return {
      recipientId: `${beBatch.batch_id}-r-${index + 1}`,
      displayName: `Penerima #${index + 1}`,
      maskedPhone: rec.masked_phone,
      freshness: "current",
      state: mapped.state,
      reason: mapped.reason,
      statusCheckedAt: beBatch.finished_at ?? beBatch.created_at,
    };
  });

  return {
    id: beBatch.batch_id,
    createdAt: beBatch.created_at,
    operatorName: session.name,
    regionLabel: meta.regionLabel?.trim() || "Wilayah Scope Operator",
    internalTitle: meta.internalTitle?.trim() || "Batch Broadcast Backend",
    category: meta.category ?? "hazard_info",
    messageBody: meta.messageBody?.trim() || "(Pesan tersimpan di backend)",
    targetCount: recipients.length,
    summary: computeSummary(recipients),
    recipients,
    gatewayMode: beBatch.mode === "simulation" ? "simulation" : "httpsms_live",
    isSimulated: beBatch.mode === "simulation",
    allowedKabupatenIds: [...session.allowedKabupatenIds],
    operatorId: session.id,
    isAiDraft: meta.isAiDraft,
    aiDraftConfirmed: meta.aiDraftConfirmed,
  };
}

function mapBackendErrorResponse(error: unknown, fallback: string): NextResponse {
  if (error instanceof BackendApiError) {
    const headers = error.retryAfter ? { "Retry-After": error.retryAfter } : undefined;
    return errorJson(error.status, error.message, { code: error.code, requestId: error.requestId }, headers);
  }
  return errorJson(502, fallback);
}

export async function handlePostBroadcastPreview(
  request: Request,
  deps?: BroadcastRouteDeps
): Promise<NextResponse> {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  if (!isBackendConfigured()) {
    return errorJson(503, "Layanan backend belum dikonfigurasi.");
  }

  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  const parsed = await parseBody(
    request,
    broadcastPreviewBffRequestSchema,
    "Payload preview broadcast tidak valid.",
    "Validasi preview broadcast gagal.",
    422
  );
  if ("response" in parsed) return parsed.response;

  const strippedMessage = stripLeadingSimulationPrefix(parsed.data.message);
  const runeLength = [...strippedMessage].length;
  if (runeLength < 1 || runeLength > 480) {
    return errorJson(422, "Isi pesan preview broadcast wajib antara 1 hingga 480 karakter.");
  }

  const token = await resolveLiveToken(request, deps);
  if (!token) return errorJson(401, "Sesi operator tidak aktif atau belum login.");

  try {
    const res = await backendRequest<unknown>({
      method: "POST",
      path: "/api/v1/operator/broadcasts/preview",
      data: {
        filter: cleanFilterPayload(parsed.data.filter),
        category: feToBackendCategory(parsed.data.category),
        message: strippedMessage,
      },
      operatorToken: token,
      origin: resolveBackendOrigin(request),
      client: deps?.backendClient,
      fallbackMessage: "Gagal membuat preview target broadcast dari backend.",
    });

    const parsedPreview = backendBroadcastPreviewSchema.safeParse(res.payload);
    if (!parsedPreview.success) {
      return errorJson(502, "Format respons preview broadcast backend tidak valid.");
    }

    const preview = parsedPreview.data;
    const cache = getLiveCache();
    cache.previewsById.set(preview.preview_id, {
      operatorId: auth.session.id,
      internalTitle: parsed.data.internalTitle,
      regionLabel: parsed.data.regionLabel,
      category: backendToFeCategory(preview.category),
      messageBody: preview.message,
      isAiDraft: parsed.data.isAiDraft,
    });
    pruneMapIfNeeded(cache.previewsById);

    return okJson({ preview, backendMode: true }, 201);
  } catch (error: unknown) {
    if (
      error instanceof BackendApiError &&
      (error.status === 400 || error.status === 422) &&
      parsed.data.category === "aid_info" &&
      /category|enum|kategori|invalid/i.test(error.message)
    ) {
      return errorJson(
        error.status,
        'Kategori "Informasi Bantuan" (aid_information) belum didukung oleh enum preview pada backend Go saat ini. Gunakan kategori lain atau koordinasikan pembaruan enum backend.',
        { code: error.code, requestId: error.requestId }
      );
    }
    return mapBackendErrorResponse(error, "Gagal membuat preview target broadcast dari backend.");
  }
}

export async function handleLivePostBroadcast(
  request: Request,
  session: OperatorSession,
  deps?: BroadcastRouteDeps
): Promise<NextResponse> {
  const token = await resolveLiveToken(request, deps);
  if (!token) return errorJson(401, "Sesi operator tidak aktif atau belum login.");

  const parsed = await parseBody(
    request,
    backendBroadcastConfirmBffSchema,
    "Payload konfirmasi broadcast tidak valid.",
    "Validasi konfirmasi broadcast gagal.",
    422
  );
  if ("response" in parsed) return parsed.response;

  const input = parsed.data;
  if (input.isAiDraft === true && input.aiDraftConfirmed !== true) {
    return errorJson(400, "Draft AI wajib ditinjau dan dikonfirmasi operator sebelum dikirim.");
  }

  const rawIdem = request.headers.get("idempotency-key");
  let idempotencyKey: string;
  if (rawIdem !== null) {
    const trimmed = rawIdem.trim();
    if (trimmed.length === 0 || Buffer.byteLength(trimmed, "utf8") > 128) {
      return errorJson(422, "Header Idempotency-Key harus berukuran 1 sampai 128 byte.");
    }
    idempotencyKey = trimmed;
  } else {
    idempotencyKey = randomUUID();
  }

  try {
    const res = await backendRequest<unknown>({
      method: "POST",
      path: "/api/v1/operator/broadcasts",
      data: { preview_id: input.preview_id },
      operatorToken: token,
      origin: resolveBackendOrigin(request),
      idempotencyKey,
      client: deps?.backendClient,
      fallbackMessage: "Gagal mengirim batch broadcast ke backend.",
    });

    const parsedBatch = backendBroadcastBatchSchema.safeParse(res.payload);
    if (!parsedBatch.success) {
      return errorJson(502, "Format respons batch broadcast backend tidak valid.");
    }

    const beBatch = parsedBatch.data;
    const cache = getLiveCache();
    const rawPreview = cache.previewsById.get(beBatch.preview_id);
    const cachedPreview =
      rawPreview?.operatorId === session.id ? rawPreview : undefined;
    const batch = mapBackendBatchToRecord(
      beBatch,
      {
        internalTitle: input.internalTitle ?? cachedPreview?.internalTitle,
        regionLabel: input.regionLabel ?? cachedPreview?.regionLabel,
        category: input.category ?? cachedPreview?.category,
        messageBody: input.messageBody ?? cachedPreview?.messageBody,
        isAiDraft: input.isAiDraft ?? cachedPreview?.isAiDraft,
        aiDraftConfirmed: input.aiDraftConfirmed,
      },
      session
    );
    cache.batchesById.set(batch.id, batch);
    cache.batchOwnerById.set(batch.id, session.id);
    pruneBatchCacheIfNeeded(cache);

    return okJson({ batch, backendBatch: beBatch }, res.status === 200 ? 200 : 202);
  } catch (error: unknown) {
    return mapBackendErrorResponse(error, "Gagal mengirim batch broadcast ke backend.");
  }
}

export async function handleLiveGetBroadcastStatus(
  request: Request,
  session: OperatorSession,
  deps?: BroadcastRouteDeps
): Promise<NextResponse> {
  const token = await resolveLiveToken(request, deps);
  if (!token) return errorJson(401, "Sesi operator tidak aktif atau belum login.");

  const batchId = new URL(request.url).searchParams.get("batchId")?.trim();
  if (!batchId || !isUuidString(batchId)) {
    return errorJson(400, "Parameter batchId wajib berupa UUID yang valid.");
  }

  try {
    const res = await backendRequest<unknown>({
      method: "GET",
      path: `/api/v1/operator/broadcasts/${encodeURIComponent(batchId)}`,
      operatorToken: token,
      client: deps?.backendClient,
      fallbackMessage: "Gagal memeriksa status batch broadcast dari backend.",
    });

    const parsedBatch = backendBroadcastBatchSchema.safeParse(res.payload);
    if (!parsedBatch.success) {
      return errorJson(502, "Format respons status broadcast backend tidak valid.");
    }

    const beBatch = parsedBatch.data;
    const cache = getLiveCache();
    const existingOwner = cache.batchOwnerById.get(beBatch.batch_id);
    const prevBatch =
      existingOwner === session.id
        ? cache.batchesById.get(beBatch.batch_id)
        : undefined;
    const rawPreview = cache.previewsById.get(beBatch.preview_id);
    const cachedPreview =
      rawPreview?.operatorId === session.id ? rawPreview : undefined;
    const batch = mapBackendBatchToRecord(
      beBatch,
      {
        internalTitle: prevBatch?.internalTitle ?? cachedPreview?.internalTitle,
        regionLabel: prevBatch?.regionLabel ?? cachedPreview?.regionLabel,
        category: prevBatch?.category ?? cachedPreview?.category,
        messageBody: prevBatch?.messageBody ?? cachedPreview?.messageBody,
        isAiDraft: prevBatch?.isAiDraft ?? cachedPreview?.isAiDraft,
        aiDraftConfirmed: prevBatch?.aiDraftConfirmed,
      },
      session
    );

    if (!existingOwner || existingOwner === session.id) {
      cache.batchesById.set(batch.id, batch);
      cache.batchOwnerById.set(batch.id, session.id);
      pruneBatchCacheIfNeeded(cache);
    }

    return okJson({ batch, backendBatch: beBatch }, 200);
  } catch (error: unknown) {
    return mapBackendErrorResponse(error, "Gagal memeriksa status batch broadcast dari backend.");
  }
}
