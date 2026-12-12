import type {
  DataContextAdapter,
  RegionContextInput,
} from "@/lib/ai/knowledgeContracts";
import { SIMULATED_POSKO } from "@/lib/data/poskoDataset";
import {
  SIMULATED_FAMILY_CIRCLES,
  SIMULATED_MAGMA_HAZARDS,
  SIMULATED_MEMBERS,
  SIMULATED_REGIONS,
} from "@/lib/data/simulationDataset";
import { getUniqueMembers, matchesRegionFilter } from "@/lib/geo/hazardMath";
import {
  piiSafeDynamicKnowledgeSchema,
  type PiiSafeDynamicKnowledge,
} from "@/lib/validation/schemas";
import type { RegionFilterState } from "@/types/cuak";

function resolveRegionLabel(input: RegionContextInput): string {
  const allowedRegions = SIMULATED_REGIONS.filter((region) =>
    input.allowedKabupatenIds.includes(region.id)
  );
  if (input.kabupatenId === "all") {
    const names = allowedRegions.map((r) => r.name).join(", ");
    return names ? `Semua Wilayah Izin (${names})` : "Wilayah Izin";
  }
  const kab = allowedRegions.find((r) => r.id === input.kabupatenId);
  if (!kab) return "Wilayah Di Luar Izin";
  if (input.kecamatanId === "all") {
    return `${kab.name} (Semua Kecamatan)`;
  }
  const kec = kab.kecamatan.find((k) => k.id === input.kecamatanId);
  return `${kab.name}, ${kec?.name ?? "Kecamatan"}`;
}

function resolveKabupatenName(kabupatenId: string): string {
  return SIMULATED_REGIONS.find((r) => r.id === kabupatenId)?.name ?? kabupatenId;
}

function resolveKecamatanName(kecamatanId: string | null): string {
  if (!kecamatanId) return "Kecamatan Tidak Diketahui";
  for (const kab of SIMULATED_REGIONS) {
    const kec = kab.kecamatan.find((k) => k.id === kecamatanId);
    if (kec) return kec.name;
  }
  return kecamatanId;
}

export class SimulationDataAdapter implements DataContextAdapter {
  readonly mode = "mock" as const;

  async getRegionSnapshot(
    input: RegionContextInput
  ): Promise<PiiSafeDynamicKnowledge> {
    const filter: RegionFilterState = {
      kabupatenId: input.kabupatenId,
      kecamatanId: input.kecamatanId,
      useRadiusFilter: input.useRadiusFilter,
      radiusKm: input.radiusKm,
      radiusCenterLat: input.radiusCenterLat,
      radiusCenterLng: input.radiusCenterLng,
    };

    const isTelemetryFault =
      input.faultMode === "error" ||
      input.faultMode === "loading" ||
      input.faultMode === "empty";

    const filteredMembers = isTelemetryFault
      ? []
      : SIMULATED_MEMBERS.filter((member) =>
          matchesRegionFilter(member, filter, input.allowedKabupatenIds)
        );
    const uniqueMembers = getUniqueMembers(filteredMembers);

    const totalFamiliesInScope = isTelemetryFault
      ? 0
      : SIMULATED_FAMILY_CIRCLES.filter((circle) =>
          circle.memberIds.some((memberId) => {
            const member = SIMULATED_MEMBERS.find((m) => m.id === memberId);
            return member
              ? matchesRegionFilter(member, filter, input.allowedKabupatenIds)
              : false;
          })
        ).length;

    let latestCheckInAt: string | null = null;
    const breakdownMap = new Map<
      string,
      PiiSafeDynamicKnowledge["kecamatanBreakdown"][number]
    >();

    for (const member of uniqueMembers) {
      if (
        member.checkInAt &&
        (!latestCheckInAt || member.checkInAt > latestCheckInAt)
      ) {
        latestCheckInAt = member.checkInAt;
      }

      const kecName = resolveKecamatanName(member.location.kecamatanId);
      const entry = breakdownMap.get(kecName) ?? {
        kecamatanName: kecName,
        totalUsers: 0,
        sosCount: 0,
        unconfirmedCount: 0,
        safeCount: 0,
        staleGpsCount: 0,
        exposedCount: 0,
      };
      entry.totalUsers += 1;
      if (member.safetyStatus === "sos") entry.sosCount += 1;
      if (member.safetyStatus === "unconfirmed") entry.unconfirmedCount += 1;
      if (member.safetyStatus === "safe") entry.safeCount += 1;
      if (member.location.freshness !== "current") entry.staleGpsCount += 1;
      if (member.geoRisk === "exposed") entry.exposedCount += 1;
      breakdownMap.set(kecName, entry);
    }

    const magmaAvailable =
      input.faultMode !== "magma_down" &&
      input.faultMode !== "error" &&
      input.faultMode !== "loading";

    const magmaHazards = !magmaAvailable
      ? []
      : SIMULATED_MAGMA_HAZARDS.filter(
          (hazard) =>
            input.allowedKabupatenIds.includes(hazard.kabupatenId) &&
            (input.kabupatenId === "all" ||
              hazard.kabupatenId === input.kabupatenId)
        ).map((hazard) => ({
          title: hazard.title,
          type: hazard.type,
          alertLevel: hazard.alertLevel,
          kabupatenName: resolveKabupatenName(hazard.kabupatenId),
          recommendedRadiusKm: hazard.recommendedRadiusKm,
          summary: hazard.summary,
          sourceLabel: hazard.sourceLabel,
          updatedAt: hazard.updatedAt,
        }));

    const poskoList = SIMULATED_POSKO.filter(
      (posko) =>
        input.allowedKabupatenIds.includes(posko.kabupatenId) &&
        (input.kabupatenId === "all" ||
          posko.kabupatenId === input.kabupatenId) &&
        (input.kecamatanId === "all" || posko.kecamatanId === input.kecamatanId)
    ).map((posko) => ({
      name: posko.name,
      kecamatanName: resolveKecamatanName(posko.kecamatanId),
      capacityTotal: posko.capacityTotal,
      capacityAvailable: posko.capacityAvailable,
      accessStatus: posko.accessStatus,
      officialRouteLabel: posko.officialRouteLabel,
      officialRouteVerified: posko.officialRouteVerified,
      verificationStatus: posko.verificationStatus,
      sourceLabel: posko.sourceLabel,
      updatedAt: posko.updatedAt,
    }));

    const snapshot: PiiSafeDynamicKnowledge = {
      dataSourceMode: "simulation",
      regionLabel: resolveRegionLabel(input),
      radiusFilterSummary: {
        active: input.useRadiusFilter,
        radiusKm: input.useRadiusFilter ? input.radiusKm : null,
      },
      magmaAvailable,
      magmaHazards,
      aggregateStats: {
        totalUniqueUsers: uniqueMembers.length,
        totalFamiliesInScope,
        sosUsers: uniqueMembers.filter((m) => m.safetyStatus === "sos").length,
        sosWithStaleGpsCount: uniqueMembers.filter(
          (m) => m.safetyStatus === "sos" && m.location.freshness === "stale"
        ).length,
        unconfirmedUsers: uniqueMembers.filter((m) => m.safetyStatus === "unconfirmed").length,
        safeUsers: uniqueMembers.filter((m) => m.safetyStatus === "safe").length,
        currentGpsUsers: uniqueMembers.filter((m) => m.location.freshness === "current").length,
        staleGpsUsers: uniqueMembers.filter((m) => m.location.freshness === "stale").length,
        unavailableGpsUsers: uniqueMembers.filter((m) => m.location.freshness === "unavailable").length,
        exposedUsers: uniqueMembers.filter((m) => m.geoRisk === "exposed").length,
        outsideZoneUsers: uniqueMembers.filter((m) => m.geoRisk === "outside_mapped_zone").length,
        unknownRiskUsers: uniqueMembers.filter((m) => m.geoRisk === "unknown").length,
        latestCheckInAt,
      },
      kecamatanBreakdown: Array.from(breakdownMap.values()),
      poskoList,
      telemetryUnavailable: isTelemetryFault || uniqueMembers.length === 0,
    };

    return piiSafeDynamicKnowledgeSchema.parse(snapshot);
  }
}
