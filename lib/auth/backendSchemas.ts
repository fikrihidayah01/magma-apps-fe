import { z } from "zod";

export const liveLoginPayloadSchema = z
  .object({
    identifier: z.string().trim().optional(),
    passcode: z.string().optional(),
    username: z.string().trim().optional(),
    password: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const rawUser = data.username ?? data.identifier ?? "";
    const rawPass = data.password ?? data.passcode ?? "";

    if (rawUser.trim().length < 1 || rawUser.trim().length > 128) {
      ctx.addIssue({
        code: "custom",
        path: ["identifier"],
        message: "Username atau email operator wajib diisi (1-128 karakter).",
      });
    }

    if (rawPass.length < 1 || rawPass.length > 72) {
      ctx.addIssue({
        code: "custom",
        path: ["passcode"],
        message: "Kata sandi wajib diisi (1-72 karakter).",
      });
    }
  })
  .transform((data) => ({
    username: (data.username ?? data.identifier ?? "").trim(),
    password: data.password ?? data.passcode ?? "",
  }));

export type LiveLoginPayloadInput = z.infer<typeof liveLoginPayloadSchema>;

export const backendLoginPayloadSchema = z.object({
  expires_at: z.string().min(1).optional(),
});

export const backendOperatorMeSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  region_ids: z.array(z.string()),
});

export type BackendOperatorMe = z.infer<typeof backendOperatorMeSchema>;

export const backendOperatorRegionSchema = z.object({
  id: z.string().min(1),
  parent_id: z.string().nullable(),
  name: z.string().min(1),
  level: z.enum(["city", "district"]),
  source: z.string(),
  boundary_version: z.string(),
  data_mode: z.enum(["live", "simulation"]),
  boundary: z.unknown().nullable(),
});

export type BackendOperatorRegion = z.infer<typeof backendOperatorRegionSchema>;

export const backendOperatorRegionsPayloadSchema = z.object({
  regions: z.array(backendOperatorRegionSchema),
});

export type BackendOperatorRegionsPayload = z.infer<
  typeof backendOperatorRegionsPayloadSchema
>;

export const operatorRegionsQuerySchema = z.object({
  region_id: z
    .string()
    .trim()
    .max(128, "Parameter region_id melebihi batas 128 karakter.")
    .optional(),
});
