import { z } from "zod";

export const scenarioProfileSchema = z.enum([
  "operator_lumajang",
  "operator_sleman",
  "mobile_denied",
]);

export const loginPayloadSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Masukkan email atau username operator minimal 3 karakter."),
  passcode: z
    .string()
    .min(6, "Kata sandi minimal 6 karakter."),
  scenarioProfile: scenarioProfileSchema.optional(),
});

export type LoginPayloadInput = z.infer<typeof loginPayloadSchema>;

export const localhostAutoLoginSchema = z.object({
  autoLogin: z.literal(true),
  scenarioProfile: scenarioProfileSchema,
});

export type LocalhostAutoLoginInput = z.infer<typeof localhostAutoLoginSchema>;

export const broadcastCategorySchema = z.enum([
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
]);

export function hasDisallowedPlaceholder(value: string): boolean {
  if (
    /\{[^}]*\}/.test(value) ||
    /<[^>]*>/.test(value) ||
    /_{3,}/.test(value) ||
    /XXX/.test(value)
  ) {
    return true;
  }

  const bracketMatches = value.match(/\[[^\]]*\]/g);
  if (!bracketMatches) {
    return false;
  }

  return bracketMatches.some(
    (token, index) =>
      !(
        index === 0 &&
        token === "[SIMULASI CUAK]" &&
        value.startsWith("[SIMULASI CUAK]")
      )
  );
}

export function hasDecimalCoordinate(value: string): boolean {
  return /-?\d{1,3}\.\d{3,}/.test(value);
}

export const aiAnalyzeRequestSchema = z.object({
  kabupatenId: z.string().trim().min(1),
  kecamatanId: z.string().trim().min(1),
  useRadiusFilter: z.boolean(),
  radiusKm: z.number().min(1).max(100),
  radiusCenterLat: z.number().min(-90).max(90),
  radiusCenterLng: z.number().min(-180).max(180),
  faultMode: z
    .enum(["normal", "loading", "error", "empty", "magma_down"])
    .optional(),
});

export type AiAnalyzeRequestInput = z.infer<typeof aiAnalyzeRequestSchema>;

export const aiTemplateRequestSchema = aiAnalyzeRequestSchema.extend({
  category: broadcastCategorySchema,
});

export type AiTemplateRequestInput = z.infer<typeof aiTemplateRequestSchema>;

export const aiEvacuationAnalysisSchema = z.object({
  situationSummary: z.string().trim().min(1),
  prioritySummary: z.string().trim().min(1),
  proposedOperatorActions: z.array(z.string().trim().min(1)).min(1).max(6),
  evacuationCandidates: z.array(
    z.object({
      poskoName: z.string().trim().min(1),
      kecamatanName: z.string().trim().min(1),
      verificationStatus: z.enum(["verified", "candidate_unverified"]),
      rationale: z.string().trim().min(1),
      missingChecks: z.array(z.string().trim().min(1)),
    })
  ),
  recommendedCategory: broadcastCategorySchema,
  recommendedCategoryReason: z.string().trim().min(1),
  informationSources: z.array(z.string().trim().min(1)).min(1).max(6),
  dataLimitations: z.array(z.string().trim().min(1)).min(1).max(6),
});

export type AiEvacuationAnalysisOutput = z.infer<
  typeof aiEvacuationAnalysisSchema
>;

export const aiBroadcastTemplateSchema = z.object({
  category: broadcastCategorySchema,
  internalTitle: z
    .string()
    .trim()
    .min(3, "Judul internal minimal 3 karakter.")
    .max(80, "Judul internal maksimal 80 karakter.")
    .refine(
      (val) => !hasDisallowedPlaceholder(val),
      "Judul internal tidak boleh mengandung placeholder."
    )
    .refine(
      (val) => !hasDecimalCoordinate(val),
      "Judul internal tidak boleh mengandung koordinat GPS."
    ),
  messageBody: z
    .string()
    .trim()
    .min(10, "Isi pesan SMS minimal 10 karakter.")
    .max(459, "Panjang pesan maksimal 3 segmen SMS (459 karakter).")
    .refine(
      (val) => !hasDisallowedPlaceholder(val),
      "Isi pesan tidak boleh mengandung placeholder."
    )
    .refine(
      (val) => !hasDecimalCoordinate(val),
      "Isi pesan tidak boleh mengandung koordinat GPS."
    ),
  groundingNotes: z.array(z.string().trim().min(1)),
  warnings: z.array(z.string().trim().min(1)),
});

export type AiBroadcastTemplateOutput = z.infer<
  typeof aiBroadcastTemplateSchema
>;

export const broadcastPayloadSchema = z
  .object({
    internalTitle: z
      .string()
      .trim()
      .min(3, "Judul internal minimal 3 karakter.")
      .max(80, "Judul internal maksimal 80 karakter."),
    category: broadcastCategorySchema,
    messageBody: z
      .string()
      .trim()
      .min(10, "Isi pesan SMS minimal 10 karakter.")
      .max(459, "Panjang pesan maksimal 3 segmen SMS (459 karakter)."),
    regionLabel: z.string().trim().min(2),
    recipientIds: z
      .array(z.string().trim().min(1))
      .max(25, "Batas maksimal 25 penerima per batch."),
    includeStaleGps: z.boolean(),
    simulateGatewayOffline: z.boolean().optional(),
    isAiDraft: z.boolean().optional(),
    aiDraftConfirmed: z.boolean().optional(),
    smokeTest: z.boolean().optional(),
    smokeTestPhone: z.string().trim().optional(),
    clientRequestId: z.string().trim().min(8).max(64).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.smokeTest && data.recipientIds.length < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["recipientIds"],
        message: "Minimal harus ada 1 penerima valid.",
      });
    }
    if (
      data.smokeTest &&
      (!data.smokeTestPhone || data.smokeTestPhone.trim().length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["smokeTestPhone"],
        message: "Nomor tujuan uji terbatas wajib diisi.",
      });
    }
  });

export type BroadcastPayloadInput = z.infer<typeof broadcastPayloadSchema>;

export const broadcastResendSchema = z.object({
  batchId: z.string().trim().min(1),
  recipientIds: z
    .array(z.string().trim().min(1))
    .min(1, "Minimal 1 penerima gagal harus dipilih.")
    .max(25, "Batas maksimal 25 penerima per pengiriman ulang."),
});

export type BroadcastResendInput = z.infer<typeof broadcastResendSchema>;

export const piiSafeDynamicKnowledgeSchema = z
  .object({
    dataSourceMode: z.enum(["simulation", "live_backend"]),
    regionLabel: z.string().min(1),
    radiusFilterSummary: z
      .object({
        active: z.boolean(),
        radiusKm: z.number().nullable(),
      })
      .strict(),
    magmaAvailable: z.boolean(),
    magmaHazards: z.array(
      z
        .object({
          title: z.string(),
          type: z.enum(["volcano", "earthquake", "tsunami", "landslide"]),
          alertLevel: z.enum(["normal", "waspada", "siaga", "awas"]),
          kabupatenName: z.string(),
          recommendedRadiusKm: z.number().nullable(),
          summary: z.string(),
          sourceLabel: z.string(),
          updatedAt: z.string(),
        })
        .strict()
    ),
    aggregateStats: z
      .object({
        totalUniqueUsers: z.number().int().min(0),
        totalFamiliesInScope: z.number().int().min(0),
        sosUsers: z.number().int().min(0),
        sosWithStaleGpsCount: z.number().int().min(0),
        unconfirmedUsers: z.number().int().min(0),
        safeUsers: z.number().int().min(0),
        currentGpsUsers: z.number().int().min(0),
        staleGpsUsers: z.number().int().min(0),
        unavailableGpsUsers: z.number().int().min(0),
        exposedUsers: z.number().int().min(0),
        outsideZoneUsers: z.number().int().min(0),
        unknownRiskUsers: z.number().int().min(0),
        latestCheckInAt: z.string().nullable(),
      })
      .strict(),
    kecamatanBreakdown: z.array(
      z
        .object({
          kecamatanName: z.string(),
          totalUsers: z.number().int().min(0),
          sosCount: z.number().int().min(0),
          unconfirmedCount: z.number().int().min(0),
          safeCount: z.number().int().min(0),
          staleGpsCount: z.number().int().min(0),
          exposedCount: z.number().int().min(0),
        })
        .strict()
    ),
    poskoList: z.array(
      z
        .object({
          name: z.string(),
          kecamatanName: z.string(),
          capacityTotal: z.number().int().nullable(),
          capacityAvailable: z.number().int().nullable(),
          accessStatus: z.string(),
          officialRouteLabel: z.string().nullable(),
          officialRouteVerified: z.boolean(),
          verificationStatus: z.enum(["verified", "candidate_unverified"]),
          sourceLabel: z.string(),
          updatedAt: z.string(),
        })
        .strict()
    ),
    telemetryUnavailable: z.boolean(),
  })
  .strict();

export type PiiSafeDynamicKnowledge = z.infer<
  typeof piiSafeDynamicKnowledgeSchema
>;
