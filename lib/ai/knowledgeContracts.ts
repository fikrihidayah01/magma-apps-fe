import type { PiiSafeDynamicKnowledge } from "@/lib/validation/schemas";
import type { BroadcastCategory, DemoFaultMode } from "@/types/cuak";

export interface RegionContextInput {
  allowedKabupatenIds: string[];
  kabupatenId: string;
  kecamatanId: string;
  useRadiusFilter: boolean;
  radiusKm: number;
  radiusCenterLat: number | null;
  radiusCenterLng: number | null;
  faultMode?: DemoFaultMode;
  operatorToken?: string;
  regionLabel?: string;
  districtNamesById?: Record<string, string>;
  kabupatenLevel?: "city" | "district";
  allowedCityIds?: string[];
  districtIds?: string[];
}

export interface DataContextAdapter {
  readonly mode: "mock" | "live";
  getRegionSnapshot(input: RegionContextInput): Promise<PiiSafeDynamicKnowledge>;
}

export class BackendUnavailableError extends Error {
  readonly status = 503;

  constructor(
    message = "Backend bersama Find My CUAK belum terkonfigurasi atau tidak dapat dijangkau."
  ) {
    super(message);
    this.name = "BackendUnavailableError";
  }
}

export class PiiLeakDetectedError extends Error {
  readonly status = 500;

  constructor(message: string) {
    super(message);
    this.name = "PiiLeakDetectedError";
  }
}

export const STATIC_CUAK_KNOWLEDGE = [
  "Anda adalah asisten analitik operasional untuk petugas resmi MAGMA Indonesia / PVMBG / BMKG / BPBD pada aplikasi Find My CUAK (Cek, Update, Amankan Keluarga).",
  "ATURAN NON-FABRIKASI: Hanya gunakan bahaya, wilayah, angka agregat, dan nama posko yang ada secara eksplisit dalam DYNAMIC_KNOWLEDGE. Dilarang keras mengarang nama lokasi, rute, kapasitas, waktu, atau angka baru.",
  "BATAS KESELAMATAN: Dilarang memprediksi bencana di masa depan. Dilarang menyatakan area '100% aman' hanya berdasarkan radius atau tidak adanya laporan. Jangan pernah menganggap warga tidak melapor atau GPS mati berarti aman.",
  "ATURAN EVAKUASI & POSKO: Dilarang mengeluarkan instruksi evakuasi otonom atau menyebut posko terverifikasi apabila pada DYNAMIC_KNOWLEDGE tidak terdapat posko dengan verificationStatus='verified' dan officialRouteVerified=true. Kandidat dengan verificationStatus='candidate_unverified' wajib ditandai perlu verifikasi petugas.",
  "ATURAN DRAFT SMS: Tulis dalam Bahasa Indonesia resmi yang singkat, jelas, menyebut tindakan spesifik, wilayah target, dan sumber (MAGMA Indonesia / Petugas CUAK). Utamakan 1 segmen SMS (<= 160 karakter) jika informasi penting tetap utuh, dan tidak pernah melebihi 459 karakter. Jika dataSourceMode='simulation', awali pesan dengan '[SIMULASI CUAK] '. Dilarang keras memasukkan placeholder seperti {...}, [...], <...>, ___, XXX, serta dilarang memasukkan koordinat GPS angka desimal.",
  "PRIVASI: Tidak ada data pribadi warga (nama, nomor telepon, koordinat individu) dalam konteks, dan jangan pernah menghasilkan nomor telepon atau koordinat.",
].join("\n\n");

const ISO_TIMESTAMP_RE =
  /\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?/g;
const PHONE_PATTERN_RE =
  /(?:^|[^\d])(?:\+62|62|08|\+\d)[\d\s\-*().]{6,}\d|\+\*{2,}[\d\s\-*().]*\d/;
const MASKED_ASTERISK_RE = /\*{3,}/;
const COORD_DECIMAL_RE = /-?\d{1,3}\.\d{3,}/;
const SAFE_RADIUS_SCALAR_RE =
  /"(?:radiusKm|recommendedRadiusKm)"\s*:\s*\d+(?:\.\d+)?/g;
const FAMILY_CODE_RE = /\bFC-[A-Z0-9-]+\b/i;
const EMAIL_PATTERN_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const FORBIDDEN_PII_KEY_RE =
  /"(?:displayName|display_name|maskedPhone|masked_phone|phone_e164|phoneNumber|email|checkInNote|check_in_note|latitude|longitude|accuracyMeters|locationLabel|userId|user_id|inviteCode|invite_code)"\s*:/i;
const CITIZEN_NAME_LABEL_RE =
  /\b(?:nama\s+(?:warga|lengkap|anggota)|display\s*name)\s*:/i;

export function assertNoPiiInString(
  serializedPrompt: string,
  extraForbiddenTokens?: readonly string[]
): void {
  const withoutIsoTimestamps = serializedPrompt.replace(ISO_TIMESTAMP_RE, " ");

  if (
    PHONE_PATTERN_RE.test(withoutIsoTimestamps) ||
    MASKED_ASTERISK_RE.test(withoutIsoTimestamps)
  ) {
    throw new PiiLeakDetectedError(
      "Terdeteksi pola nomor telepon atau nomor tersamar pada payload AI."
    );
  }
  const withoutSafeScalars = withoutIsoTimestamps.replace(
    SAFE_RADIUS_SCALAR_RE,
    '"radiusKm":0'
  );
  if (COORD_DECIMAL_RE.test(withoutSafeScalars)) {
    throw new PiiLeakDetectedError(
      "Terdeteksi pola koordinat desimal GPS pada payload AI."
    );
  }
  if (FAMILY_CODE_RE.test(withoutIsoTimestamps)) {
    throw new PiiLeakDetectedError("Terdeteksi kode keluarga pada payload AI.");
  }
  if (EMAIL_PATTERN_RE.test(withoutIsoTimestamps)) {
    throw new PiiLeakDetectedError("Terdeteksi alamat email pada payload AI.");
  }
  if (FORBIDDEN_PII_KEY_RE.test(withoutIsoTimestamps)) {
    throw new PiiLeakDetectedError(
      "Terdeteksi field PII terlarang pada struktur payload AI."
    );
  }
  if (CITIZEN_NAME_LABEL_RE.test(withoutIsoTimestamps)) {
    throw new PiiLeakDetectedError(
      "Terdeteksi label identitas nama warga pada payload AI."
    );
  }

  if (extraForbiddenTokens && extraForbiddenTokens.length > 0) {
    const lowerPrompt = serializedPrompt.toLowerCase();
    for (const token of extraForbiddenTokens) {
      const normalized = token.trim().toLowerCase();
      if (normalized.length > 0 && lowerPrompt.includes(normalized)) {
        throw new PiiLeakDetectedError(
          "Terdeteksi token identitas sensitif pada payload AI."
        );
      }
    }
  }
}

export interface TemplateReadinessResult {
  ready: boolean;
  missingFields: string[];
  message: string;
}

export function checkTemplateDataReadiness(
  knowledge: PiiSafeDynamicKnowledge,
  category: BroadcastCategory
): TemplateReadinessResult {
  const missingFields: string[] = [];

  if (
    knowledge.telemetryUnavailable ||
    knowledge.aggregateStats.totalUniqueUsers === 0
  ) {
    missingFields.push(
      "Data telemetri dan cakupan warga aktif pada wilayah terpilih belum tersedia."
    );
  }

  if (
    category === "hazard_info" &&
    (!knowledge.magmaAvailable || knowledge.magmaHazards.length === 0)
  ) {
    missingFields.push(
      "Layer data bahaya MAGMA Indonesia pada wilayah ini tidak tersedia."
    );
  }

  if (category === "evacuation_instruction") {
    if (!knowledge.magmaAvailable || knowledge.magmaHazards.length === 0) {
      missingFields.push(
        "Data bahaya MAGMA Indonesia belum tersedia untuk mendasari instruksi evakuasi."
      );
    }
    const hasVerifiedPoskoAndRoute = knowledge.poskoList.some(
      (posko) =>
        posko.verificationStatus === "verified" &&
        posko.officialRouteVerified &&
        posko.officialRouteLabel !== null
    );
    if (!hasVerifiedPoskoAndRoute) {
      missingFields.push(
        "Data posko terverifikasi dan jalur evakuasi resmi terverifikasi belum tersedia untuk wilayah ini."
      );
    }
  }

  if (category === "post_change") {
    const hasVerifiedPosko = knowledge.poskoList.some(
      (posko) => posko.verificationStatus === "verified"
    );
    if (!hasVerifiedPosko) {
      missingFields.push(
        "Belum ada posko terverifikasi untuk menerbitkan perubahan posko pada wilayah ini."
      );
    }
  }

  // checkin_request and aid_info require active telemetry only; live Go BE has poskoList: []
  // so aid_info must not be blocked with 422 when verified posko data is absent.

  if (missingFields.length > 0) {
    return {
      ready: false,
      missingFields,
      message: `Draft AI untuk kategori ini diblokir karena data wajib belum lengkap: ${missingFields.join(" ")}`,
    };
  }

  return {
    ready: true,
    missingFields: [],
    message: "Data konteks memenuhi syarat untuk pembuatan draft AI.",
  };
}
