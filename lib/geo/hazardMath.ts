import type {
  FamilyCircleRecord,
  FamilyMemberRecord,
  RegionFilterState,
  SafetyStatus,
} from "@/types/cuak";

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return EARTH_RADIUS_KM * c;
}

export function isMemberInScope(
  member: FamilyMemberRecord,
  allowedKabupatenIds: string[]
): boolean {
  if (!member.location.kabupatenId) {
    return false;
  }
  return allowedKabupatenIds.includes(member.location.kabupatenId);
}

export function matchesRegionFilter(
  member: FamilyMemberRecord,
  filter: RegionFilterState,
  allowedKabupatenIds: string[]
): boolean {
  if (!isMemberInScope(member, allowedKabupatenIds)) {
    return false;
  }

  if (
    filter.kabupatenId !== "all" &&
    member.location.kabupatenId !== filter.kabupatenId
  ) {
    return false;
  }

  if (
    filter.kecamatanId !== "all" &&
    member.location.kecamatanId !== filter.kecamatanId
  ) {
    return false;
  }

  if (filter.useRadiusFilter) {
    if (
      filter.radiusCenterLat === null ||
      filter.radiusCenterLng === null ||
      !Number.isFinite(filter.radiusCenterLat) ||
      !Number.isFinite(filter.radiusCenterLng) ||
      member.location.latitude === null ||
      member.location.longitude === null
    ) {
      return false;
    }
    const distance = haversineDistanceKm(
      filter.radiusCenterLat,
      filter.radiusCenterLng,
      member.location.latitude,
      member.location.longitude
    );
    if (distance > filter.radiusKm) {
      return false;
    }
  }

  return true;
}

export function deriveFamilyStatus(
  visibleMembers: FamilyMemberRecord[],
  hasOutOfScopeMembers: boolean
): SafetyStatus {
  if (visibleMembers.some((m) => m.safetyStatus === "sos")) {
    return "sos";
  }
  if (
    hasOutOfScopeMembers ||
    visibleMembers.length === 0 ||
    visibleMembers.some((m) => m.safetyStatus === "unconfirmed")
  ) {
    return "unconfirmed";
  }
  return "safe";
}

export function getFamilyPriorityWeight(status: SafetyStatus): number {
  if (status === "sos") return 0;
  if (status === "unconfirmed") return 1;
  return 2;
}

export function computeSmsSegments(message: string): number {
  if (message.length === 0) return 0;
  if (message.length <= 160) return 1;
  return Math.ceil(message.length / 153);
}

export function getUniqueMembers(
  members: FamilyMemberRecord[]
): FamilyMemberRecord[] {
  const seen = new Map<string, FamilyMemberRecord>();
  for (const member of members) {
    if (!seen.has(member.userId)) {
      seen.set(member.userId, member);
    }
  }
  return Array.from(seen.values());
}

export function formatTimeWib(iso: string | null): string {
  if (!iso) return "Belum tersedia";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Format waktu tidak valid";
  return `${new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date)} WIB`;
}

export function getLatestTimestamp(
  circle: FamilyCircleRecord,
  members: FamilyMemberRecord[]
): string {
  let latest = circle.lastUpdatedAt;
  for (const member of members) {
    const candidate = member.checkInAt ?? member.location.recordedAt;
    if (candidate && candidate > latest) {
      latest = candidate;
    }
  }
  return latest;
}
