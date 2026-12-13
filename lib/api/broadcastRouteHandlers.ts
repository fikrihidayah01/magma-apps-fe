import type { NextResponse } from "next/server";
import {
  handleLiveGetBroadcastStatus,
  handleLivePostBroadcast,
  handlePostBroadcastPreview,
  listLiveBatchesForOperator,
} from "@/lib/api/broadcastBackendAdapter";
import {
  authorizeOperator,
  checkSameOrigin,
  errorJson,
  NO_STORE_HEADERS,
  okJson,
  resolveLiveToken,
  type BroadcastRouteDeps,
} from "@/lib/api/broadcastRouteHelpers";
import { isBackendConfigured } from "@/lib/api/server";

export { handlePostBroadcastPreview, NO_STORE_HEADERS, type BroadcastRouteDeps };

function isRequestObject(
  value: Request | BroadcastRouteDeps | undefined
): value is Request {
  if (!value || typeof value !== "object") return false;
  return (
    value instanceof Request ||
    typeof (value as Request).headers?.get === "function"
  );
}

export async function handleGetBroadcast(
  requestOrDeps?: Request | BroadcastRouteDeps,
  maybeDeps?: BroadcastRouteDeps
): Promise<NextResponse> {
  if (!isBackendConfigured()) {
    return errorJson(503, "Layanan backend belum dikonfigurasi.");
  }
  const request = isRequestObject(requestOrDeps) ? requestOrDeps : undefined;
  const deps = isRequestObject(requestOrDeps) ? maybeDeps : requestOrDeps;
  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  const token = await resolveLiveToken(request, deps);
  if (!token) {
    return errorJson(401, "Sesi operator tidak aktif atau belum login.");
  }
  return okJson({
    batches: listLiveBatchesForOperator(auth.session.id),
    backendMode: true,
  });
}

export async function handlePostBroadcast(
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

  return handleLivePostBroadcast(request, auth.session, deps);
}

export async function handleGetBroadcastStatus(
  request: Request,
  deps?: BroadcastRouteDeps
): Promise<NextResponse> {
  if (!isBackendConfigured()) {
    return errorJson(503, "Layanan backend belum dikonfigurasi.");
  }

  const auth = await authorizeOperator(deps, request);
  if ("response" in auth) return auth.response;

  return handleLiveGetBroadcastStatus(request, auth.session, deps);
}

export async function handlePostBroadcastResend(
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

  return errorJson(
    400,
    "Pengiriman ulang per penerima tidak tersedia pada mode backend terintegrasi. Buat preview target dan batch baru."
  );
}
