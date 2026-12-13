import type { OperatorDashboardSnapshot } from "@/types/cuak";

export interface DashboardKpiViewModel {
  hasSnapshot: boolean;
  families: number | null;
  users: number | null;
  sos: number | null;
  unconfirmed: number | null;
  safe: number | null;
  gpsStale: number | null;
  locationUnknown: number | null;
  locationUnknownText: string;
  exclusiveSafetyTotal: number | null;
  hasTelemetryOverlap: boolean;
  asOf: string | null;
  freshnessCutoff: string | null;
}

export function buildDashboardKpiViewModel(
  snapshot: OperatorDashboardSnapshot | null
): DashboardKpiViewModel {
  if (!snapshot) {
    return {
      hasSnapshot: false,
      families: null,
      users: null,
      sos: null,
      unconfirmed: null,
      safe: null,
      gpsStale: null,
      locationUnknown: null,
      locationUnknownText: "Tidak tersedia",
      exclusiveSafetyTotal: null,
      hasTelemetryOverlap: false,
      asOf: null,
      freshnessCutoff: null,
    };
  }

  const { kpi, locationUnknown, asOf, freshnessCutoff } = snapshot;
  const exclusiveSafetyTotal = kpi.sos + kpi.unconfirmed + kpi.safe;
  const locationUnknownText =
    locationUnknown === null ? "Tidak tersedia" : String(locationUnknown);
  const hasTelemetryOverlap =
    kpi.gpsStale > 0 || (locationUnknown !== null && locationUnknown > 0);

  return {
    hasSnapshot: true,
    families: kpi.families,
    users: kpi.users,
    sos: kpi.sos,
    unconfirmed: kpi.unconfirmed,
    safe: kpi.safe,
    gpsStale: kpi.gpsStale,
    locationUnknown,
    locationUnknownText,
    exclusiveSafetyTotal,
    hasTelemetryOverlap,
    asOf,
    freshnessCutoff,
  };
}
