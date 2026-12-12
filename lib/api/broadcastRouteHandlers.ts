import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import {
  handleLiveGetBroadcastStatus,
  handleLivePostBroadcast,
  handlePostBroadcastPreview,
  listLiveBatchesForOperator,
} from "@/lib/api/broadcastBackendAdapter";
import {
  authorizeOperator,
  buildBatchId,
  checkSameOrigin,
  computeSummary,
  errorJson,
  findAccessibleBatch,
  findIdempotentBatchResponse,
  mapHttpSmsErrorResponse,
  MASKED_SMOKE_TEST_PHONE,
  NO_STORE_HEADERS,
  okJson,
  parseBody,
  resolveLiveTargetPhone,
  resolveLiveToken,
  type BroadcastRouteDeps,
} from "@/lib/api/broadcastRouteHelpers";
import { listAccessibleBatches, saveBroadcastBatch, updateBroadcastBatch } from "@/lib/api/broadcastStore";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  assertLiveRecipientAllowed,
  fetchHttpSmsMessageStatus,
  HttpSmsClientError,
  HttpSmsGuardError,
  sendHttpSmsMessage,
  SMOKE_TEST_EXACT_MESSAGE,
} from "@/lib/api/external/httpsms";
import { isBackendConfigured } from "@/lib/api/server";
import { OPERATIONAL_MEMBERS } from "@/lib/data/operatorDataset";
import { broadcastPayloadSchema, broadcastResendSchema, type BroadcastPayloadInput } from "@/lib/validation/schemas";
import type { BroadcastBatchRecord, BroadcastRecipientOutcome, OperatorSession, SmsDeliveryState } from "@/types/cuak";

export { handlePostBroadcastPreview, NO_STORE_HEADERS, type BroadcastRouteDeps };

function isRequestObject(value: Request | BroadcastRouteDeps | undefined): value is Request {
  if (!value || typeof value !== "object") return false;
  return value instanceof Request || typeof (value as Request).headers?.get === "function";
}

async function handleSmokeTestBroadcast(
  input: BroadcastPayloadInput,
  session: OperatorSession,
  deps?: BroadcastRouteDeps
): Promise<NextResponse> {
  const existing = findIdempotentBatchResponse(
    input.clientRequestId,
    session,
    "Batch uji terbatas berada di luar cakupan izin operator."
  );
  if (existing) return existing;

  try {
    assertLiveRecipientAllowed(input.smokeTestPhone?.trim() ?? "");
  } catch (error: unknown) {
    return mapHttpSmsErrorResponse(error);
  }

  if (input.messageBody !== SMOKE_TEST_EXACT_MESSAGE) {
    return errorJson(400, "Pesan uji terbatas httpSMS wajib menggunakan teks pengujian resmi yang ditentukan.");
  }

  const requestId = input.clientRequestId ?? `req-smoke-${randomUUID()}`;
  try {
    const result = await sendHttpSmsMessage({
      to: ALLOWLISTED_SMOKE_TEST_NUMBER,
      content: SMOKE_TEST_EXACT_MESSAGE,
      requestId,
      client: deps?.httpSmsClient,
      senderNumber: deps?.senderNumber,
    });
    const recipient: BroadcastRecipientOutcome = {
      recipientId: "smoke-test-allowlisted",
      displayName: "Nomor Uji Terbatas (Allowlist)",
      maskedPhone: MASKED_SMOKE_TEST_PHONE,
      freshness: "current",
      state: result.state,
      reason: result.reason,
      gatewayMessageId: result.gatewayMessageId,
      requestId: result.requestId,
      statusCheckedAt: new Date().toISOString(),
    };
    const batch: BroadcastBatchRecord = {
      id: buildBatchId("BATCH-LIVE"),
      createdAt: new Date().toISOString(),
      operatorName: session.name,
      regionLabel: input.regionLabel,
      internalTitle: input.internalTitle,
      category: input.category,
      messageBody: SMOKE_TEST_EXACT_MESSAGE,
      targetCount: 1,
      summary: computeSummary([recipient]),
      recipients: [recipient],
      gatewayMode: "httpsms_live",
      isSimulated: false,
      allowedKabupatenIds: [...session.allowedKabupatenIds],
      operatorId: session.id,
      isAiDraft: input.isAiDraft,
      aiDraftConfirmed: input.aiDraftConfirmed,
    };
    return okJson({ batch: saveBroadcastBatch(batch, input.clientRequestId) }, 201);
  } catch (error: unknown) {
    return mapHttpSmsErrorResponse(error);
  }
}

function simOutcome(index: number, offline?: boolean): { state: SmsDeliveryState; reason: string } {
  if (offline) return { state: "failed", reason: "Gateway HP pengirim sedang offline." };
  if (index === 0) return { state: "delivered", reason: "Laporan terima tersedia dari gateway lokal." };
  if (index % 3 === 2) return { state: "failed", reason: "Kegagalan pengiriman pada operator seluler tujuan." };
  if (index % 2 === 1) return { state: "sent", reason: "Dikirim dari perangkat httpSMS, menunggu bukti tiba." };
  return { state: "accepted", reason: "Diterima antrean gateway httpSMS (bukan bukti tiba)." };
}

function handleSimulatedBroadcast(input: BroadcastPayloadInput, session: OperatorSession): NextResponse {
  const existing = findIdempotentBatchResponse(
    input.clientRequestId,
    session,
    "Batch broadcast berada di luar cakupan izin operator."
  );
  if (existing) return existing;

  const uniqueIds = Array.from(new Set(input.recipientIds));
  const eligibleMembers = uniqueIds
    .map((id) => OPERATIONAL_MEMBERS.find((m) => m.userId === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .filter((m) => {
      if (!m.location.kabupatenId || !session.allowedKabupatenIds.includes(m.location.kabupatenId)) return false;
      if (!m.maskedPhone || !m.hasSmsConsent) return false;
      return input.includeStaleGps || m.location.freshness === "current";
    });

  const deduplicatedPhones = new Set<string>();
  const finalTargets = eligibleMembers.filter((m) => {
    if (!m.maskedPhone || deduplicatedPhones.has(m.maskedPhone)) return false;
    deduplicatedPhones.add(m.maskedPhone);
    return true;
  });
  if (finalTargets.length === 0) {
    return errorJson(400, "Tidak ada penerima valid dalam cakupan izin saat ini.");
  }

  const recipients: BroadcastRecipientOutcome[] = finalTargets.map((member, index) => ({
    recipientId: member.userId,
    displayName: member.displayName,
    maskedPhone: member.maskedPhone ?? "-",
    freshness: member.location.freshness,
    ...simOutcome(index, input.simulateGatewayOffline),
  }));

  const batch: BroadcastBatchRecord = {
    id: buildBatchId("BATCH-SIM"),
    createdAt: new Date().toISOString(),
    operatorName: session.name,
    regionLabel: input.regionLabel,
    internalTitle: input.internalTitle,
    category: input.category,
    messageBody: input.messageBody.trim(),
    targetCount: recipients.length,
    summary: computeSummary(recipients),
    recipients,
    gatewayMode: input.simulateGatewayOffline ? "offline_mock" : "simulation",
    isSimulated: true,
    allowedKabupatenIds: [...session.allowedKabupatenIds],
    operatorId: session.id,
    isAiDraft: input.isAiDraft,
    aiDraftConfirmed: input.aiDraftConfirmed,
  };
  return okJson({ batch: saveBroadcastBatch(batch, input.clientRequestId) }, 201);
}

export async function handleGetBroadcast(
  requestOrDeps?: Request | BroadcastRouteDeps,
  maybeDeps?: BroadcastRouteDeps
): Promise<NextResponse> {
  const request = isRequestObject(requestOrDeps) ? requestOrDeps : undefined;
  const deps = isRequestObject(requestOrDeps) ? maybeDeps : requestOrDeps;
  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  if (isBackendConfigured()) {
    const token = await resolveLiveToken(request, deps);
    if (!token) return errorJson(401, "Sesi operator tidak aktif atau belum login.");
    return okJson({ batches: listLiveBatchesForOperator(auth.session.id), backendMode: true });
  }
  return okJson({ batches: listAccessibleBatches(auth.session), backendMode: false });
}

export async function handlePostBroadcast(request: Request, deps?: BroadcastRouteDeps): Promise<NextResponse> {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  if (isBackendConfigured()) {
    return handleLivePostBroadcast(request, auth.session, deps);
  }

  const parsed = await parseBody(request, broadcastPayloadSchema, "Payload broadcast tidak valid.", "Validasi broadcast gagal.");
  if ("response" in parsed) return parsed.response;

  const input = parsed.data;
  if (input.isAiDraft === true && input.aiDraftConfirmed !== true) {
    return errorJson(400, "Draft AI wajib ditinjau dan dikonfirmasi operator sebelum dikirim.");
  }
  return input.smokeTest === true
    ? handleSmokeTestBroadcast(input, auth.session, deps)
    : handleSimulatedBroadcast(input, auth.session);
}

export async function handleGetBroadcastStatus(request: Request, deps?: BroadcastRouteDeps): Promise<NextResponse> {
  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  if (isBackendConfigured()) {
    return handleLiveGetBroadcastStatus(request, auth.session, deps);
  }

  const batchId = new URL(request.url).searchParams.get("batchId")?.trim();
  if (!batchId) return errorJson(400, "Parameter batchId wajib diisi.");

  const lookup = findAccessibleBatch(batchId, auth.session);
  if ("response" in lookup) return lookup.response;
  const { batch } = lookup;
  if (batch.gatewayMode !== "httpsms_live") return okJson({ batch });

  let pollError: string | undefined;
  const updatedRecipients: BroadcastRecipientOutcome[] = [];
  for (const recipient of batch.recipients) {
    if (!recipient.gatewayMessageId && !recipient.requestId) {
      updatedRecipients.push(recipient);
      continue;
    }
    try {
      const statusResult = await fetchHttpSmsMessageStatus({
        gatewayMessageId: recipient.gatewayMessageId,
        requestId: recipient.requestId,
        to: resolveLiveTargetPhone(recipient),
        client: deps?.httpSmsClient,
        senderNumber: deps?.senderNumber,
      });
      updatedRecipients.push({
        ...recipient,
        gatewayMessageId: statusResult.gatewayMessageId ?? recipient.gatewayMessageId,
        requestId: statusResult.requestId || recipient.requestId,
        state: statusResult.state,
        reason: statusResult.reason,
        statusCheckedAt: statusResult.checkedAt,
      });
    } catch (error: unknown) {
      if (error instanceof HttpSmsGuardError) return mapHttpSmsErrorResponse(error);
      pollError = error instanceof HttpSmsClientError
        ? error.message
        : "Gagal memeriksa status terbaru dari gateway httpSMS.";
      updatedRecipients.push({ ...recipient });
    }
  }

  const updatedBatch = updateBroadcastBatch({ ...batch, recipients: updatedRecipients, summary: computeSummary(updatedRecipients) });
  return okJson(pollError ? { batch: updatedBatch, pollError } : { batch: updatedBatch });
}

export async function handlePostBroadcastResend(request: Request, deps?: BroadcastRouteDeps): Promise<NextResponse> {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  if (isBackendConfigured()) {
    return errorJson(400, "Pengiriman ulang per penerima tidak tersedia pada mode backend terintegrasi. Buat preview target dan batch baru.");
  }

  const parsed = await parseBody(request, broadcastResendSchema, "Payload pengiriman ulang tidak valid.", "Validasi pengiriman ulang gagal.");
  if ("response" in parsed) return parsed.response;

  const lookup = findAccessibleBatch(parsed.data.batchId, auth.session);
  if ("response" in lookup) return lookup.response;
  const { batch } = lookup;

  const targetIdSet = new Set(parsed.data.recipientIds);
  const failedIdSet = new Set(batch.recipients.filter((r) => targetIdSet.has(r.recipientId) && r.state === "failed").map((r) => r.recipientId));
  if (failedIdSet.size === 0) {
    return errorJson(400, "Hanya penerima berstatus gagal definitif yang dapat dikirim ulang.");
  }

  const updatedRecipients: BroadcastRecipientOutcome[] = [];
  for (const recipient of batch.recipients) {
    if (!failedIdSet.has(recipient.recipientId)) {
      updatedRecipients.push(recipient);
      continue;
    }
    if (batch.gatewayMode !== "httpsms_live") {
      updatedRecipients.push({ ...recipient, state: "sent", reason: "Dikirim ulang setelah persetujuan operator.", statusCheckedAt: new Date().toISOString() });
      continue;
    }
    const targetPhone = resolveLiveTargetPhone(recipient);
    try {
      assertLiveRecipientAllowed(targetPhone);
      const result = await sendHttpSmsMessage({
        to: targetPhone,
        content: batch.messageBody,
        requestId: `req-resend-${randomUUID()}`,
        client: deps?.httpSmsClient,
        senderNumber: deps?.senderNumber,
      });
      updatedRecipients.push({
        ...recipient,
        gatewayMessageId: result.gatewayMessageId,
        requestId: result.requestId,
        state: result.state,
        reason: result.reason,
        statusCheckedAt: new Date().toISOString(),
      });
    } catch (error: unknown) {
      return mapHttpSmsErrorResponse(error);
    }
  }

  const updatedBatch = updateBroadcastBatch({ ...batch, recipients: updatedRecipients, summary: computeSummary(updatedRecipients) });
  return okJson({ batch: updatedBatch });
}
