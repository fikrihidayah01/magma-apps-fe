import { buildMonitoringFilterParams } from "@/features/monitoring/services/operatorMonitoringService";
import { apiClient } from "@/lib/api/client";
import { mapBackendFamilySummaryToCircle } from "@/lib/api/mappers/operatorMappers";
import type {
  FamilyMemberRecord,
  KabupatenOption,
  OperatorFamiliesPage,
  OperatorFamilyDetail,
  OperatorFamilySummary,
  RegionFilterState,
  ScopedFamilyView,
} from "@/types/cuak";

export interface FetchOperatorFamiliesOptions {
  status?: string;
  limit?: number;
  cursor?: string | null;
  allowedRegions?: KabupatenOption[];
}

export function enrichMemberRegions(
  members: FamilyMemberRecord[],
  regions: KabupatenOption[]
): FamilyMemberRecord[] {
  if (regions.length === 0) return members;
  const distLookup = new Map<string, { name: string; parentId: string }>();
  for (const kab of regions) {
    for (const kec of kab.kecamatan) {
      distLookup.set(kec.id, { name: kec.name, parentId: kab.id });
    }
  }

  return members.map((member) => {
    const kecId = member.location.kecamatanId;
    if (!kecId) return member;
    const match = distLookup.get(kecId);
    if (!match) return member;
    return {
      ...member,
      location: {
        ...member.location,
        kabupatenId: member.location.kabupatenId ?? match.parentId,
        locationLabel: match.name,
      },
    };
  });
}

export function toScopedFamilyView(
  summary: OperatorFamilySummary,
  members: FamilyMemberRecord[] = [],
  options: { asOf?: string; breakdownCountsKnown?: boolean } = {}
): ScopedFamilyView {
  const circle = mapBackendFamilySummaryToCircle(
    summary,
    members,
    options.asOf
  );
  const breakdownCountsKnown =
    options.breakdownCountsKnown ?? members.length > 0;

  return {
    circle,
    visibleMembers: members,
    derivedStatus: summary.safetyStatus,
    staleCount: breakdownCountsKnown
      ? members.filter((m) => m.location.freshness !== "current").length
      : 0,
    safeCount: breakdownCountsKnown
      ? members.filter((m) => m.safetyStatus === "safe").length
      : 0,
    sosCount: breakdownCountsKnown
      ? members.filter((m) => m.safetyStatus === "sos").length
      : 0,
    unconfirmedCount: breakdownCountsKnown
      ? members.filter((m) => m.safetyStatus === "unconfirmed").length
      : 0,
    visibleMemberCount: summary.visibleMembersCount,
    breakdownCountsKnown,
  };
}

export async function fetchOperatorFamilies(
  filter: RegionFilterState,
  options: FetchOperatorFamiliesOptions = {},
  signal?: AbortSignal
): Promise<OperatorFamiliesPage> {
  const params: Record<string, string | number> = {
    ...buildMonitoringFilterParams(filter, options.allowedRegions),
  };
  if (options.status && options.status !== "all") {
    params.status = options.status;
  }
  if (options.limit !== undefined) {
    params.limit = options.limit;
  }
  if (options.cursor) {
    params.cursor = options.cursor;
  }

  const response = await apiClient.get<OperatorFamiliesPage>(
    "/operator/families",
    { params, signal }
  );
  return response.data;
}

export async function fetchOperatorFamilyDetail(
  familyId: string,
  filter?: RegionFilterState,
  signal?: AbortSignal,
  allowedRegions?: KabupatenOption[]
): Promise<OperatorFamilyDetail> {
  const params = filter
    ? buildMonitoringFilterParams(filter, allowedRegions)
    : undefined;
  const response = await apiClient.get<OperatorFamilyDetail>(
    `/operator/families/${encodeURIComponent(familyId)}`,
    { params, signal }
  );
  return response.data;
}
