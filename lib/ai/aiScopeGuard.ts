import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import {
  backendOperatorRegionsPayloadSchema,
  type BackendOperatorRegion,
} from "@/lib/auth/backendSchemas";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";
import type { OperatorSession } from "@/types/cuak";

export interface AiScopeCheckResult {
  allowed: boolean;
  kabupatenLevel?: "city" | "district";
  allowedCityIds?: string[];
  districtIds?: string[];
  districtNamesById?: Record<string, string>;
}

function isKecamatanInAllowedRegions(
  kecamatanId: string,
  allowedIds: string[]
): boolean {
  if (allowedIds.includes(kecamatanId)) return true;
  return OPERATIONAL_REGIONS.some(
    (region) =>
      allowedIds.includes(region.id) &&
      region.kecamatan.some((kec) => kec.id === kecamatanId)
  );
}

async function fetchLiveScopedRegions(
  operatorToken: string
): Promise<BackendOperatorRegion[] | null> {
  try {
    const res = await backendRequest<unknown>({
      method: "GET",
      path: "/api/v1/operator/regions",
      operatorToken,
      fallbackMessage: "Gagal memuat daftar wilayah operator.",
    });
    const parsed = backendOperatorRegionsPayloadSchema.safeParse(res.payload);
    return parsed.success ? parsed.data.regions : null;
  } catch {
    return null;
  }
}

function buildRegionContextMeta(
  kabupatenId: string,
  regions: BackendOperatorRegion[]
): Omit<AiScopeCheckResult, "allowed"> {
  const districtIds: string[] = [];
  const districtNamesById: Record<string, string> = {};
  const allowedCityIds = new Set<string>();
  let kabupatenLevel: "city" | "district" | undefined;

  for (const region of regions) {
    if (region.level === "city") {
      allowedCityIds.add(region.id);
    } else {
      districtIds.push(region.id);
      districtNamesById[region.id] = region.name;
      if (region.parent_id) allowedCityIds.add(region.parent_id);
    }
    if (region.id === kabupatenId) kabupatenLevel = region.level;
  }
  if (!kabupatenLevel && allowedCityIds.has(kabupatenId)) {
    kabupatenLevel = "city";
  }

  return {
    kabupatenLevel,
    allowedCityIds: [...allowedCityIds],
    districtIds,
    districtNamesById,
  };
}

function checkAgainstLiveRegions(
  input: { kabupatenId: string; kecamatanId: string },
  allowedIds: string[],
  regions: BackendOperatorRegion[]
): AiScopeCheckResult {
  const meta = buildRegionContextMeta(input.kabupatenId, regions);
  const allowedSet = new Set(allowedIds);
  const isScopedRegion = (r: BackendOperatorRegion) =>
    allowedSet.has(r.id) || (r.parent_id !== null && allowedSet.has(r.parent_id));

  if (input.kabupatenId === "all") {
    if (input.kecamatanId === "all") return { allowed: true, ...meta };
    return {
      allowed: regions.some((r) => r.id === input.kecamatanId && isScopedRegion(r)),
      ...meta,
    };
  }

  const kabInScope =
    regions.some((r) => r.id === input.kabupatenId && isScopedRegion(r)) ||
    regions.some((r) => r.parent_id === input.kabupatenId && isScopedRegion(r));
  if (!kabInScope) return { allowed: false };
  if (input.kecamatanId === "all" || input.kecamatanId === input.kabupatenId) {
    return { allowed: true, ...meta };
  }

  const kecMatched = regions.some(
    (r) =>
      r.id === input.kecamatanId &&
      (r.parent_id === input.kabupatenId || r.id === input.kabupatenId) &&
      isScopedRegion(r)
  );
  return { allowed: kecMatched, ...meta };
}

async function isLiveRegionInOperatorScope(
  input: { kabupatenId: string; kecamatanId: string },
  session: OperatorSession,
  operatorToken?: string
): Promise<AiScopeCheckResult> {
  const allowedIds = session.allowedKabupatenIds;
  if (allowedIds.length === 0) return { allowed: false };
  if (input.kabupatenId === "all" && input.kecamatanId === "all") {
    return { allowed: true };
  }

  if (input.kabupatenId === "all") {
    if (isKecamatanInAllowedRegions(input.kecamatanId, allowedIds)) {
      return { allowed: true };
    }
  } else if (allowedIds.includes(input.kabupatenId)) {
    if (
      input.kecamatanId === "all" ||
      input.kecamatanId === input.kabupatenId ||
      allowedIds.includes(input.kecamatanId)
    ) {
      return { allowed: true };
    }
    const staticKab = OPERATIONAL_REGIONS.find((r) => r.id === input.kabupatenId);
    if (staticKab) {
      return {
        allowed: staticKab.kecamatan.some((k) => k.id === input.kecamatanId),
      };
    }
    if (
      OPERATIONAL_REGIONS.some((r) =>
        r.kecamatan.some((k) => k.id === input.kecamatanId)
      )
    ) {
      return { allowed: false };
    }
  } else {
    const staticKab = OPERATIONAL_REGIONS.find((r) => r.id === input.kabupatenId);
    if (
      staticKab &&
      staticKab.kecamatan.some((k) => allowedIds.includes(k.id))
    ) {
      return {
        allowed:
          input.kecamatanId === "all" || allowedIds.includes(input.kecamatanId),
        kabupatenLevel: "city",
        allowedCityIds: [staticKab.id],
      };
    }
  }

  if (isBackendConfigured() && operatorToken) {
    const regions = await fetchLiveScopedRegions(operatorToken);
    if (regions) {
      return checkAgainstLiveRegions(input, allowedIds, regions);
    }
  }

  return { allowed: false };
}

export async function isRegionInOperatorScope(
  input: { kabupatenId: string; kecamatanId: string },
  session: OperatorSession,
  isLiveBackend: boolean,
  operatorToken?: string
): Promise<AiScopeCheckResult> {
  if (isLiveBackend) {
    return isLiveRegionInOperatorScope(input, session, operatorToken);
  }

  if (input.kabupatenId === "all") {
    if (input.kecamatanId === "all") return { allowed: true };
    return {
      allowed: isKecamatanInAllowedRegions(
        input.kecamatanId,
        session.allowedKabupatenIds
      ),
    };
  }

  if (session.allowedKabupatenIds.includes(input.kabupatenId)) {
    if (input.kecamatanId === "all") return { allowed: true };
    const kab = OPERATIONAL_REGIONS.find((r) => r.id === input.kabupatenId);
    if (!kab) {
      return {
        allowed:
          input.kecamatanId === input.kabupatenId ||
          session.allowedKabupatenIds.includes(input.kecamatanId),
      };
    }
    return {
      allowed:
        kab.kecamatan.some((k) => k.id === input.kecamatanId) ||
        session.allowedKabupatenIds.includes(input.kecamatanId),
    };
  }

  return {
    allowed:
      input.kecamatanId !== "all" &&
      session.allowedKabupatenIds.includes(input.kecamatanId),
  };
}
