import type {
  CheckedMapLocation,
  MagmaEarthquakeItem,
  MagmaVolcanoItem,
} from "./magma";

export type SafetyStatus = "sos" | "unconfirmed" | "safe";

export type LocationFreshness = "current" | "stale" | "unavailable";

export type GeoRiskStatus = "exposed" | "outside_mapped_zone" | "unknown";

export type MagmaHazardType =
  | "volcano"
  | "earthquake"
  | "tsunami"
  | "landslide";

export type MagmaAlertLevel = "normal" | "waspada" | "siaga" | "awas";

export type OperatorRole = "operator" | "mobile_user";

export interface OperatorSession {
  id: string;
  name: string;
  email: string;
  agencyLabel: string;
  role: OperatorRole;
  allowedKabupatenIds: string[];
  isSimulated: boolean;
}

export interface KecamatanOption {
  id: string;
  name: string;
  centerLat: number | null;
  centerLng: number | null;
  parentId?: string | null;
  boundary?: unknown;
}

export interface KabupatenOption {
  id: string;
  name: string;
  province: string;
  centerLat: number | null;
  centerLng: number | null;
  kecamatan: KecamatanOption[];
  dataMode?: "live" | "simulation";
  boundary?: unknown;
}

export interface MemberLocation {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  recordedAt: string | null;
  freshness: LocationFreshness;
  kabupatenId: string | null;
  kecamatanId: string | null;
  locationLabel: string;
}

export interface FamilyMemberRecord {
  id: string;
  userId: string;
  displayName: string;
  maskedPhone: string | null;
  emergencyContact?: string | null;
  hasSmsConsent: boolean;
  safetyStatus: SafetyStatus;
  checkInNote: string | null;
  checkInAt: string | null;
  geoRisk: GeoRiskStatus;
  exposedHazardTitle: string | null;
  location: MemberLocation;
  isSimulated: boolean;
}

export interface FamilyCircleRecord {
  id: string;
  code: string;
  name: string;
  homeKecamatanName: string;
  memberIds: string[];
  hasOutOfScopeMembers: boolean;
  outOfScopeCount: number;
  lastUpdatedAt: string;
  isSimulated: boolean;
  coverageComplete?: boolean;
  visibleMembersCount?: number;
  safetyStatus?: SafetyStatus;
}

export interface MagmaHazardRecord {
  id: string;
  type: MagmaHazardType;
  title: string;
  alertLevel: MagmaAlertLevel;
  kabupatenId: string;
  latitude: number;
  longitude: number;
  recommendedRadiusKm: number | null;
  summary: string;
  sourceLabel: string;
  updatedAt: string;
  isSimulated: boolean;
}

export interface RegionFilterState {
  kabupatenId: string;
  kecamatanId: string;
  useRadiusFilter: boolean;
  radiusKm: number;
  radiusCenterLat: number | null;
  radiusCenterLng: number | null;
}

export type BroadcastCategory =
  | "hazard_info"
  | "checkin_request"
  | "evacuation_instruction"
  | "post_change"
  | "aid_info";

export type SmsDeliveryState =
  | "accepted"
  | "sent"
  | "delivered"
  | "failed"
  | "unknown";

export type BroadcastGatewayMode =
  | "simulation"
  | "offline_mock"
  | "httpsms_live";

export type PoskoVerificationStatus = "verified" | "candidate_unverified";

export interface PoskoRecord {
  id: string;
  name: string;
  kabupatenId: string;
  kecamatanId: string;
  locationLabel: string;
  capacityTotal: number | null;
  capacityAvailable: number | null;
  accessStatus: "open" | "restricted" | "unknown";
  officialRouteLabel: string | null;
  officialRouteVerified: boolean;
  verificationStatus: PoskoVerificationStatus;
  sourceLabel: string;
  updatedAt: string;
  isSimulated: boolean;
}

export interface BroadcastRecipientOutcome {
  recipientId: string;
  displayName: string;
  maskedPhone: string;
  freshness: LocationFreshness;
  state: SmsDeliveryState;
  reason?: string;
  gatewayMessageId?: string;
  requestId?: string;
  statusCheckedAt?: string;
}

export interface BroadcastBatchRecord {
  id: string;
  createdAt: string;
  operatorName: string;
  regionLabel: string;
  internalTitle: string;
  category: BroadcastCategory;
  messageBody: string;
  targetCount: number;
  summary: Record<SmsDeliveryState, number>;
  recipients: BroadcastRecipientOutcome[];
  gatewayMode: BroadcastGatewayMode;
  isSimulated: boolean;
  allowedKabupatenIds?: string[];
  operatorId?: string;
  isAiDraft?: boolean;
  aiDraftConfirmed?: boolean;
}

export interface AiEvacuationCandidate {
  poskoName: string;
  kecamatanName: string;
  verificationStatus: PoskoVerificationStatus;
  rationale: string;
  missingChecks: string[];
}

export interface AiEvacuationAnalysisResult {
  situationSummary: string;
  prioritySummary: string;
  proposedOperatorActions: string[];
  evacuationCandidates: AiEvacuationCandidate[];
  recommendedCategory: BroadcastCategory;
  recommendedCategoryReason: string;
  informationSources: string[];
  dataLimitations: string[];
  generatedAt: string;
  modelId: string;
}

export interface AiBroadcastTemplateResult {
  category: BroadcastCategory;
  internalTitle: string;
  messageBody: string;
  segmentCount: number;
  groundingNotes: string[];
  warnings: string[];
  generatedAt: string;
  modelId: string;
}

export type DemoFaultMode = "normal" | "loading" | "error" | "empty" | "magma_down";

export type WmsLayerLoadState = "idle" | "loading" | "ready" | "unavailable";

export type VsiWmsWorkspace = "pmbgi" | "stakeholder_pvmbg";

export interface VsiWmsLayerSpec {
  id: string;
  workspace: VsiWmsWorkspace;
  layerName: string;
  qualifiedName: `${VsiWmsWorkspace}:${string}`;
  label: string;
  hazardCategory: MagmaHazardType;
  defaultEnabled: boolean;
  attribution: string;
}

export interface MemberHazardDistance {
  memberId: string;
  userId: string;
  displayName: string;
  safetyStatus: SafetyStatus;
  freshness: LocationFreshness;
  isSimulatedGps: boolean;
  isSimulatedHazard: boolean;
  hasCoordinates: boolean;
  targetHazardId: string | null;
  targetHazardTitle: string | null;
  targetHazardUpdatedAt: string | null;
  distanceToTargetKm: number | null;
  withinRecommendedRadius: boolean | null;
  nearestHazardId: string | null;
  nearestHazardTitle: string | null;
  distanceToNearestKm: number | null;
  distanceToSelectionCenterKm: number | null;
}

export interface HazardMapCanvasProps {
  members: FamilyMemberRecord[];
  hazards: MagmaHazardRecord[];
  filter: RegionFilterState;
  allowedRegions?: KabupatenOption[];
  magmaUnavailable: boolean;
  showHazardLayer: boolean;
  showMemberLayer: boolean;
  enabledWmsLayers: string[];
  selectedMemberId: string | null;
  selectedHazardId: string | null;
  distanceLine?: {
    fromLat: number;
    fromLng: number;
    toLat: number;
    toLng: number;
    label: string;
  } | null;
  heightClassName?: string;
  compact?: boolean;
  fullBleed?: boolean;
  basemapId?: "carto" | "osm" | "hot" | "topo" | "satellite";
  onBasemapChange?: (id: "carto" | "osm" | "hot" | "topo" | "satellite") => void;
  hideBasemapSwitcher?: boolean;
  volcanoes?: MagmaVolcanoItem[];
  earthquakes?: MagmaEarthquakeItem[];
  selectedVolcanoCode?: string | null;
  selectedEarthquakeId?: string | null;
  checkedLocation?: CheckedMapLocation | null;
  wmsStatuses?: Record<string, WmsLayerLoadState>;
  wmsRetryTokens?: Record<string, number>;
  onWmsStatusChange?: (layerId: string, state: WmsLayerLoadState) => void;
  onBasemapError?: (hasError: boolean) => void;
  onSelectMember: (memberId: string) => void;
  onSelectHazard: (hazardId: string) => void;
  onSelectVolcano?: (code: string) => void;
  onSelectEarthquake?: (earthquakeId: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onViewportChange?: (bbox: string, zoom: number) => void;
}

export type OperatorDataSourceMode = "live" | "simulation";

export interface OperatorMonitoringCounts {
  users: number;
  families: number;
  safe: number;
  sos: number;
  unconfirmed: number;
  gpsStale: number;
}

export interface OperatorHazardSourceStatus {
  feed: string;
  source: string;
  dataMode: "live" | "simulation" | "";
  status: "available" | "stale" | "unavailable";
  stale: boolean;
  fetchedAt: string | null;
  coverage: string;
}

export interface OperatorHazardFeedItem {
  id: string;
  title: string;
  lat: number | null;
  lng: number | null;
  level: number | null;
  magnitude: number | null;
  tsunami: boolean | null;
  occurredAt: string | null;
}

export interface OperatorHazardFeed extends OperatorHazardSourceStatus {
  items: OperatorHazardFeedItem[];
}

export interface OperatorDashboardSnapshot {
  sourceMode: OperatorDataSourceMode;
  asOf: string;
  freshnessCutoff: string;
  kpi: OperatorMonitoringCounts;
  districts: Record<string, OperatorMonitoringCounts>;
  locationUnknown: number | null;
  hazardSources: OperatorHazardSourceStatus[];
}

export interface OperatorMapSnapshot {
  sourceMode: OperatorDataSourceMode;
  asOf: string;
  kpi: OperatorMonitoringCounts;
  regions: KabupatenOption[];
  visibleByDistrict: Record<string, number>;
  hazardFeeds: OperatorHazardFeed[];
  hazards: MagmaHazardRecord[];
  members: FamilyMemberRecord[];
  zoom: number;
  detailedMembersIncluded: boolean;
}

export interface OperatorFamilySummary {
  id: string;
  name: string;
  coverageComplete: boolean;
  safetyStatus: SafetyStatus;
  visibleMembersCount: number;
  members?: FamilyMemberRecord[];
}

export interface OperatorFamiliesPage {
  sourceMode: OperatorDataSourceMode;
  asOf: string;
  families: OperatorFamilySummary[];
  nextCursor: string | null;
  statusFilterApplied: boolean;
}

export interface OperatorFamilyDetail {
  sourceMode: OperatorDataSourceMode;
  family: OperatorFamilySummary;
  members: FamilyMemberRecord[];
}

export interface OperatorHazardLayersSnapshot {
  sourceMode: OperatorDataSourceMode;
  feeds: OperatorHazardFeed[];
  hazards: MagmaHazardRecord[];
  wmsStatus: "available" | "unavailable";
}

export interface ScopedFamilyView {
  circle: FamilyCircleRecord;
  visibleMembers: FamilyMemberRecord[];
  derivedStatus: SafetyStatus;
  staleCount: number;
  safeCount: number;
  sosCount: number;
  unconfirmedCount: number;
  visibleMemberCount?: number;
  breakdownCountsKnown?: boolean;
}
