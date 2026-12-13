import { z } from "zod";
import { backendOperatorRegionSchema } from "@/lib/auth/backendSchemas";

const STRICT_NUM_REGEX = /^-?(?:\d+\.?\d*|\.\d+)$/;

export function normalizeOptionalQueryString(
  raw: string | null
): string | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseOptionalQueryNumber(
  raw: string | null
): number | undefined {
  const normalized = normalizeOptionalQueryString(raw);
  if (normalized === undefined) return undefined;
  if (!STRICT_NUM_REGEX.test(normalized)) return Number.NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function parseOptionalQueryInt(raw: string | null): number | undefined {
  const normalized = normalizeOptionalQueryString(raw);
  if (normalized === undefined) return undefined;
  if (!/^-?\d+$/.test(normalized)) return Number.NaN;
  const num = Number(normalized);
  return Number.isSafeInteger(num) ? num : Number.NaN;
}

export type BboxTuple = readonly [number, number, number, number];
export const DEFAULT_BBOX_TUPLE: BboxTuple = [-180, -90, 180, 90];

export function parseBboxString(raw?: string): BboxTuple | null {
  if (raw === undefined) return DEFAULT_BBOX_TUPLE;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return DEFAULT_BBOX_TUPLE;

  const parts = trimmed.split(",").map((part) => part.trim());
  if (parts.length !== 4) return null;

  const nums: number[] = [];
  for (const part of parts) {
    if (!STRICT_NUM_REGEX.test(part)) return null;
    const val = Number(part);
    if (!Number.isFinite(val)) return null;
    nums.push(val);
  }

  const [west, south, east, north] = nums;
  if (west < -180 || east > 180 || west >= east) return null;
  if (south < -90 || north > 90 || south >= north) return null;

  return [west, south, east, north] as const;
}

const monitoringFilterShape = {
  city_id: z
    .string()
    .trim()
    .min(1, "city_id tidak boleh kosong.")
    .max(128, "Parameter city_id maksimal 128 karakter.")
    .optional(),
  district_id: z
    .string()
    .trim()
    .min(1, "district_id tidak boleh kosong.")
    .max(128, "Parameter district_id maksimal 128 karakter.")
    .optional(),
  center_lat: z
    .number("center_lat harus berupa angka valid.")
    .finite("center_lat harus berupa angka valid.")
    .min(-90, "center_lat harus antara -90 dan 90.")
    .max(90, "center_lat harus antara -90 dan 90.")
    .optional(),
  center_lng: z
    .number("center_lng harus berupa angka valid.")
    .finite("center_lng harus berupa angka valid.")
    .min(-180, "center_lng harus antara -180 dan 180.")
    .max(180, "center_lng harus antara -180 dan 180.")
    .optional(),
  radius_m: z
    .number("radius_m harus berupa angka valid.")
    .finite("radius_m harus berupa angka valid.")
    .min(1, "radius_m harus antara 1 dan 100000 meter.")
    .max(100000, "radius_m harus antara 1 dan 100000 meter.")
    .optional(),
  context_id: z
    .string()
    .trim()
    .max(100, "Parameter context_id maksimal 100 karakter.")
    .optional(),
};

function applyRadiusTriadRefine(
  data: {
    center_lat?: number;
    center_lng?: number;
    radius_m?: number;
  },
  ctx: z.RefinementCtx
): void {
  const fields = [data.center_lat, data.center_lng, data.radius_m];
  const presentCount = fields.filter((val) => val !== undefined).length;
  if (presentCount > 0 && presentCount < 3) {
    ctx.addIssue({
      code: "custom",
      path: ["radius_m"],
      message:
        "Filter radius memerlukan center_lat, center_lng, dan radius_m secara lengkap.",
    });
  }
}

export const monitoringFilterQuerySchema = z
  .object(monitoringFilterShape)
  .superRefine(applyRadiusTriadRefine);

export type MonitoringFilterQuery = z.infer<typeof monitoringFilterQuerySchema>;

export const operatorMapQuerySchema = z
  .object({
    ...monitoringFilterShape,
    bbox: z.string().trim().optional(),
    zoom: z
      .number("zoom harus berupa bilangan bulat 0-24.")
      .int("zoom harus berupa bilangan bulat 0-24.")
      .min(0, "zoom minimal 0.")
      .max(24, "zoom maksimal 24.")
      .default(0),
  })
  .superRefine((data, ctx) => {
    applyRadiusTriadRefine(data, ctx);
    if (data.bbox !== undefined && parseBboxString(data.bbox) === null) {
      ctx.addIssue({
        code: "custom",
        path: ["bbox"],
        message: "Format bbox harus west,south,east,north yang valid.",
      });
    }
  });

export type OperatorMapQuery = z.infer<typeof operatorMapQuerySchema>;

export const operatorFamilyStatusFilterSchema = z.enum([
  "all",
  "sos",
  "safe",
  "unconfirmed",
  "stale",
]);

export type OperatorFamilyStatusFilter = z.infer<
  typeof operatorFamilyStatusFilterSchema
>;

export const operatorFamiliesQuerySchema = z
  .object({
    ...monitoringFilterShape,
    limit: z
      .number("limit harus berupa bilangan bulat 1-100.")
      .int("limit harus berupa bilangan bulat 1-100.")
      .min(1, "limit minimal 1.")
      .max(100, "limit maksimal 100.")
      .default(25),
    cursor: z
      .string()
      .trim()
      .min(1, "cursor tidak boleh kosong.")
      .max(128, "Parameter cursor maksimal 128 karakter.")
      .optional(),
    status: operatorFamilyStatusFilterSchema.default("all"),
  })
  .superRefine(applyRadiusTriadRefine);

export type OperatorFamiliesQuery = z.infer<typeof operatorFamiliesQuerySchema>;

export const operatorFamilyIdUuidSchema = z.uuid(
  "ID keluarga harus berupa UUID yang valid."
);

export const operatorFamilyIdSimSchema = z
  .string()
  .trim()
  .min(1, "ID keluarga wajib diisi.")
  .max(128, "ID keluarga maksimal 128 karakter.")
  .regex(/^[a-zA-Z0-9_-]+$/, "Format ID keluarga tidak valid.");

export const backendMonitoringFilterSchema = z.object({
  city_id: z.string().optional(),
  district_id: z.string().optional(),
  center_lat: z.number().optional(),
  center_lng: z.number().optional(),
  radius_m: z.number().optional(),
  context_id: z.string().optional(),
});

export const backendMonitoringCountsSchema = z.object({
  users: z.number().int().min(0),
  families: z.number().int().min(0),
  safe: z.number().int().min(0),
  sos: z.number().int().min(0),
  unconfirmed: z.number().int().min(0),
  gps_stale: z.number().int().min(0),
});

export type BackendMonitoringCounts = z.infer<
  typeof backendMonitoringCountsSchema
>;

export const backendHazardItemSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  lat: z.number().finite().nullable(),
  lng: z.number().finite().nullable(),
  level: z.number().int().nullable().optional(),
  magnitude: z.number().finite().nullable().optional(),
  tsunami: z.boolean().nullable().optional(),
  occurred_at: z.string().nullable().optional(),
});

export type BackendHazardItem = z.infer<typeof backendHazardItemSchema>;

export const backendHazardFeedSchema = z.object({
  feed: z.string().min(1),
  source: z.string(),
  data_mode: z.enum(["live", "simulation", ""]),
  status: z.enum(["available", "stale", "unavailable"]),
  stale: z.boolean(),
  fetched_at: z.string().nullable(),
  coverage: z.string(),
  items: z
    .array(backendHazardItemSchema)
    .nullable()
    .optional()
    .transform((items) => items ?? []),
});

export type BackendHazardFeed = z.infer<typeof backendHazardFeedSchema>;

export const backendMonitoringDashboardPayloadSchema = z.object({
  as_of: z.string().min(1),
  freshness_cutoff: z.string().min(1),
  filter: backendMonitoringFilterSchema.optional().default({}),
  kpi: backendMonitoringCountsSchema,
  districts: z
    .record(z.string(), backendMonitoringCountsSchema.nullable())
    .nullable()
    .optional()
    .transform((raw) => {
      const normalized: Record<string, BackendMonitoringCounts> = {};
      if (!raw) return normalized;
      for (const [key, val] of Object.entries(raw)) {
        if (val !== null) {
          normalized[key] = val;
        }
      }
      return normalized;
    }),
  location_unknown: z.number().int().nullable(),
  hazard_sources: z
    .array(backendHazardFeedSchema)
    .nullable()
    .optional()
    .transform((sources) => sources ?? []),
});

export type BackendMonitoringDashboardPayload = z.infer<
  typeof backendMonitoringDashboardPayloadSchema
>;

export const backendMonitoringMemberSchema = z.object({
  user_id: z.string().min(1),
  display_name: z.string(),
  district_id: z.string(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  recorded_at: z.string().min(1),
  safety_status: z.enum(["safe", "sos", "unconfirmed"]),
  location_freshness: z.enum(["fresh", "stale"]),
  hazard_exposure: z.string(),
});

export type BackendMonitoringMember = z.infer<
  typeof backendMonitoringMemberSchema
>;

export const backendMonitoringFamilySchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  coverage_complete: z.boolean(),
  safety_status: z.enum(["safe", "sos", "unconfirmed"]),
  visible_members: z.number().int().min(0),
  members: z.array(backendMonitoringMemberSchema).nullable().optional(),
});

export type BackendMonitoringFamily = z.infer<
  typeof backendMonitoringFamilySchema
>;

export const backendMonitoringFamilyDetailPayloadSchema =
  backendMonitoringFamilySchema.extend({
    members: z
      .array(backendMonitoringMemberSchema)
      .nullable()
      .optional()
      .transform((members) => members ?? []),
  });

export type BackendMonitoringFamilyDetailPayload = z.infer<
  typeof backendMonitoringFamilyDetailPayloadSchema
>;

export const backendMonitoringFamilyPagePayloadSchema = z.object({
  families: z
    .array(backendMonitoringFamilySchema)
    .nullable()
    .optional()
    .transform((families) => families ?? []),
  next_cursor: z.string().nullable(),
  as_of: z.string().min(1),
});

export type BackendMonitoringFamilyPagePayload = z.infer<
  typeof backendMonitoringFamilyPagePayloadSchema
>;

export const backendMonitoringMapFeatureSchema = z.object({
  type: z.literal("Feature"),
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([
      z.number().finite().min(-180).max(180),
      z.number().finite().min(-90).max(90),
    ]),
  }),
  properties: z.object({
    user_id: z.string().min(1),
    safety_status: z.enum(["safe", "sos", "unconfirmed"]),
    location_freshness: z.enum(["fresh", "stale"]),
    hazard_exposure: z.string(),
  }),
});

export type BackendMonitoringMapFeature = z.infer<
  typeof backendMonitoringMapFeatureSchema
>;

export const backendMonitoringMapPayloadSchema = z.object({
  as_of: z.string().min(1),
  filter: backendMonitoringFilterSchema.optional().default({}),
  kpi: backendMonitoringCountsSchema,
  regions: z
    .array(backendOperatorRegionSchema)
    .nullable()
    .optional()
    .transform((regions) => regions ?? []),
  visible_by_district: z
    .record(z.string(), z.number().int().min(0))
    .nullable()
    .optional()
    .transform((val) => val ?? {}),
  hazard_feeds: z
    .array(backendHazardFeedSchema)
    .nullable()
    .optional()
    .transform((feeds) => feeds ?? []),
  members: z.object({
    type: z.literal("FeatureCollection"),
    features: z
      .array(backendMonitoringMapFeatureSchema)
      .nullable()
      .optional()
      .transform((features) => features ?? []),
  }),
});

export type BackendMonitoringMapPayload = z.infer<
  typeof backendMonitoringMapPayloadSchema
>;

export const backendHazardLayersPayloadSchema = z.object({
  feeds: z
    .array(backendHazardFeedSchema)
    .nullable()
    .optional()
    .transform((feeds) => feeds ?? []),
  wms: z.object({
    status: z.enum(["available", "unavailable"]),
  }),
});

export type BackendHazardLayersPayload = z.infer<
  typeof backendHazardLayersPayloadSchema
>;
