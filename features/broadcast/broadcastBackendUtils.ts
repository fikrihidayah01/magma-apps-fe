import {
  stripLeadingSimulationPrefix,
  type BackendBroadcastBatch,
  type BroadcastPreviewFilter,
} from "@/lib/api/broadcastBackendSchemas";
import type {
  BroadcastCategory,
  KabupatenOption,
  RegionFilterState,
} from "@/types/cuak";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function stripSimulationPrefix(message: string): string {
  return stripLeadingSimulationPrefix(message);
}

export function isUuidString(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function buildBackendMonitoringFilter(
  filter: RegionFilterState,
  allowedKabupatenIds?: string[],
  allowedRegions?: KabupatenOption[]
): BroadcastPreviewFilter {
  const payload: BroadcastPreviewFilter = {};
  const isDistrictKabupaten =
    filter.kabupatenId !== "all" &&
    (filter.kabupatenId.startsWith("kec-") ||
      Boolean(
        allowedRegions?.some((region) =>
          region.kecamatan.some((kec) => kec.id === filter.kabupatenId)
        )
      ));

  if (isDistrictKabupaten) {
    if (filter.kecamatanId === "all") {
      payload.district_id = filter.kabupatenId;
    }
  } else {
    const canSendCityId =
      filter.kabupatenId !== "all" &&
      (filter.kecamatanId === "all" ||
        !allowedKabupatenIds ||
        allowedKabupatenIds.length === 0 ||
        allowedKabupatenIds.includes(filter.kabupatenId) ||
        Boolean(allowedRegions?.some((region) => region.id === filter.kabupatenId)));
    if (canSendCityId) {
      payload.city_id = filter.kabupatenId;
    }
  }
  if (filter.kecamatanId !== "all") {
    payload.district_id = filter.kecamatanId;
  }
  if (
    filter.useRadiusFilter &&
    Number.isFinite(filter.radiusCenterLat) &&
    Number.isFinite(filter.radiusCenterLng) &&
    Number.isFinite(filter.radiusKm)
  ) {
    payload.center_lat = filter.radiusCenterLat;
    payload.center_lng = filter.radiusCenterLng;
    payload.radius_m = Math.min(
      100000,
      Math.max(1, Math.round(filter.radiusKm * 1000))
    );
  }
  return payload;
}

export function buildPreviewRequestKey(
  filter: RegionFilterState,
  category: BroadcastCategory,
  strippedMessage: string
): string {
  return [
    filter.kabupatenId,
    filter.kecamatanId,
    String(filter.useRadiusFilter),
    String(filter.radiusKm),
    String(filter.radiusCenterLat),
    String(filter.radiusCenterLng),
    category,
    strippedMessage,
  ].join("|");
}

export function isTerminalBackendBatchStatus(
  status: BackendBroadcastBatch["status"]
): boolean {
  return status !== "queued";
}

export function mapBackendBatchStatusLabel(
  status: BackendBroadcastBatch["status"]
): string {
  switch (status) {
    case "queued":
      return "Dalam Antrean";
    case "completed":
      return "Selesai";
    case "partial":
      return "Sebagian Berhasil";
    case "failed":
      return "Gagal";
    case "cancelled":
      return "Dibatalkan";
    default:
      return "Status Belum Diketahui";
  }
}

const EXCLUSION_LABELS: Record<string, string> = {
  stale_gps: "GPS basi (>30m):",
  no_sms_consent: "Tanpa izin SMS:",
  missing_phone: "Nomor belum tersedia:",
  invalid_phone: "Format nomor tidak valid:",
  duplicate_phone: "Duplikat nomor digabung:",
};

export function getBackendExclusionRows(
  exclusions: Record<string, number>
): Array<{ key: string; label: string; count: number }> {
  const orderedKeys = [
    "no_sms_consent",
    "missing_phone",
    "invalid_phone",
    "duplicate_phone",
    "stale_gps",
  ];
  const seen = new Set<string>();
  const rows: Array<{ key: string; label: string; count: number }> = [];

  for (const key of orderedKeys) {
    seen.add(key);
    rows.push({
      key,
      label: EXCLUSION_LABELS[key] ?? `${key}:`,
      count: exclusions[key] ?? 0,
    });
  }

  for (const [key, value] of Object.entries(exclusions)) {
    if (seen.has(key)) continue;
    rows.push({
      key,
      label: EXCLUSION_LABELS[key] ?? `${key}:`,
      count: value,
    });
  }

  return rows;
}

export function isPreviewExpiredTimestamp(
  expiresAt: string,
  nowMs = Date.now()
): boolean {
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return true;
  return parsed <= nowMs;
}
