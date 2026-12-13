import type { OperatorSession } from "@/types/cuak";

export const SESSION_COOKIE_NAME = "cuak_operator_session";
export const BACKEND_SESSION_COOKIE_NAME = "cuak_operator";
export const BE_SESSION_COOKIE_NAME = BACKEND_SESSION_COOKIE_NAME;

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
} as const;

export type OperatorProfileKey =
  | "operator_lumajang"
  | "operator_sleman"
  | "mobile_denied";

export const VALID_OPERATOR_SESSIONS = new Set<string>([
  "operator_lumajang",
  "operator_sleman",
]);

export const OPERATOR_ACCOUNTS: Record<OperatorProfileKey, OperatorSession> = {
  operator_lumajang: {
    id: "op-sim-lmj-01",
    name: "Operator PVMBG Lumajang",
    email: "operator.lumajang@cuak.id",
    agencyLabel: "Posko PVMBG / BPBD Lumajang",
    role: "operator",
    allowedKabupatenIds: ["kab-lumajang", "kab-malang"],
    isSimulated: false,
  },
  operator_sleman: {
    id: "op-sim-slm-01",
    name: "Operator PVMBG Sleman",
    email: "operator.sleman@cuak.id",
    agencyLabel: "Posko PVMBG / BPBD Sleman",
    role: "operator",
    allowedKabupatenIds: ["kab-sleman"],
    isSimulated: false,
  },
  mobile_denied: {
    id: "usr-sim-mobile-01",
    name: "Pengguna Aplikasi Mobile",
    email: "warga.mobile@cuak.id",
    agencyLabel: "Pengguna Aplikasi Mobile (Non-Operator)",
    role: "mobile_user",
    allowedKabupatenIds: [],
    isSimulated: false,
  },
};

export const OPERATOR_IDENTIFIER_ALIASES: Record<string, OperatorProfileKey> = {
  "operator.lumajang@cuak.id": "operator_lumajang",
  "operator.lumajang@simulasi.cuak": "operator_lumajang",
  "operator.lumajang": "operator_lumajang",
  "op-sim-lmj-01": "operator_lumajang",
  "operator.sleman@cuak.id": "operator_sleman",
  "operator.sleman@simulasi.cuak": "operator_sleman",
  "operator.sleman": "operator_sleman",
  "op-sim-slm-01": "operator_sleman",
  "warga.mobile@cuak.id": "mobile_denied",
  "warga.mobile@simulasi.cuak": "mobile_denied",
  "warga.mobile": "mobile_denied",
};

export function resolveOperatorProfileByIdentifier(
  identifier: string
): OperatorProfileKey | null {
  const normalized = identifier.trim().toLowerCase();
  return OPERATOR_IDENTIFIER_ALIASES[normalized] ?? null;
}
