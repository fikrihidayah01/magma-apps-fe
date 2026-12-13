import { z } from "zod";
import { broadcastCategorySchema } from "@/lib/validation/schemas";
import type { BroadcastCategory } from "@/types/cuak";

export const backendBroadcastCategorySchema = z.enum([
  "hazard_information",
  "check_in_request",
  "evacuation_instruction",
  "shelter_update",
  "aid_information",
]);

export type BackendBroadcastCategory = z.infer<
  typeof backendBroadcastCategorySchema
>;

export function feToBackendCategory(
  category: BroadcastCategory | BackendBroadcastCategory
): BackendBroadcastCategory {
  switch (category) {
    case "hazard_info":
    case "hazard_information":
      return "hazard_information";
    case "checkin_request":
    case "check_in_request":
      return "check_in_request";
    case "evacuation_instruction":
      return "evacuation_instruction";
    case "post_change":
    case "shelter_update":
      return "shelter_update";
    case "aid_info":
    case "aid_information":
      return "aid_information";
  }
}

export function backendToFeCategory(
  category: BroadcastCategory | BackendBroadcastCategory
): BroadcastCategory {
  switch (category) {
    case "hazard_info":
    case "hazard_information":
      return "hazard_info";
    case "checkin_request":
    case "check_in_request":
      return "checkin_request";
    case "evacuation_instruction":
      return "evacuation_instruction";
    case "post_change":
    case "shelter_update":
      return "post_change";
    case "aid_info":
    case "aid_information":
      return "aid_info";
  }
}

export function stripLeadingSimulationPrefix(raw: string): string {
  return raw.replace(/^(?:\s*\[SIMULASI\s+CUAK\]\s*)+/i, "").trim();
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidString(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export const broadcastPreviewFilterSchema = z
  .object({
    city_id: z.string().trim().min(1).max(128).optional(),
    district_id: z.string().trim().min(1).max(128).optional(),
    center_lat: z.number().finite().min(-90).max(90).optional(),
    center_lng: z.number().finite().min(-180).max(180).optional(),
    radius_m: z.number().finite().min(1).max(100000).optional(),
    context_id: z.string().trim().max(100).optional(),
  })
  .superRefine((data, ctx) => {
    const count = [data.center_lat, data.center_lng, data.radius_m].filter(
      (v) => v !== undefined
    ).length;
    if (count > 0 && count < 3) {
      ctx.addIssue({
        code: "custom",
        path: ["radius_m"],
        message:
          "Filter radius memerlukan center_lat, center_lng, dan radius_m secara lengkap.",
      });
    }
  });

export type BroadcastPreviewFilter = z.infer<
  typeof broadcastPreviewFilterSchema
>;

export const broadcastPreviewBffRequestSchema = z.object({
  filter: broadcastPreviewFilterSchema.optional().default({}),
  category: z.union([broadcastCategorySchema, backendBroadcastCategorySchema]),
  message: z.string(),
  internalTitle: z.string().trim().max(80).optional(),
  regionLabel: z.string().trim().max(160).optional(),
  isAiDraft: z.boolean().optional(),
});

export type BroadcastPreviewBffRequest = z.infer<
  typeof broadcastPreviewBffRequestSchema
>;

export const backendBroadcastPreviewSchema = z.object({
  preview_id: z.string().min(1),
  mode: z.string(),
  expires_at: z.string().min(1),
  category: backendBroadcastCategorySchema,
  message: z.string().min(1),
  candidates: z.number().int().min(0),
  fresh_users: z.number().int().min(0),
  eligible_users: z.number().int().min(0),
  unique_numbers: z.number().int().min(0),
  masked_numbers: z
    .array(z.string())
    .nullable()
    .optional()
    .transform((items) => items ?? []),
  exclusions: z
    .record(z.string(), z.number().int().min(0))
    .nullable()
    .optional()
    .transform((val) => val ?? {}),
  encoding: z.string().min(1),
  segments_per_sms: z.number().int().min(0),
});

export type BackendBroadcastPreview = z.infer<
  typeof backendBroadcastPreviewSchema
>;

export const backendBroadcastConfirmBffSchema = z.object({
  preview_id: z.uuid("preview_id harus berupa UUID yang valid."),
  internalTitle: z.string().trim().max(80).optional(),
  regionLabel: z.string().trim().max(160).optional(),
  category: broadcastCategorySchema.optional(),
  messageBody: z.string().trim().max(520).optional(),
  isAiDraft: z.boolean().optional(),
  aiDraftConfirmed: z.boolean().optional(),
});

export type BackendBroadcastConfirmBffRequest = z.infer<
  typeof backendBroadcastConfirmBffSchema
>;

export const backendBroadcastRecipientStatusSchema = z.object({
  masked_phone: z.string(),
  status: z.enum(["queued", "simulated", "failed", "unknown", "cancelled"]),
});

export type BackendBroadcastRecipientStatus = z.infer<
  typeof backendBroadcastRecipientStatusSchema
>;

export const backendBroadcastBatchSchema = z.object({
  batch_id: z.string().min(1),
  preview_id: z.string().min(1),
  mode: z.string(),
  status: z.enum([
    "queued",
    "completed",
    "partial",
    "failed",
    "unknown",
    "cancelled",
  ]),
  created_at: z.string().min(1),
  finished_at: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  recipients: z
    .array(backendBroadcastRecipientStatusSchema)
    .nullable()
    .optional()
    .transform((items) => items ?? []),
});

export type BackendBroadcastBatch = z.infer<typeof backendBroadcastBatchSchema>;
