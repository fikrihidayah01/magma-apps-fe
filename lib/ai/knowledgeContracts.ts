import {
  SIMULATED_FAMILY_CIRCLES,
  SIMULATED_MEMBERS,
} from "@/lib/data/simulationDataset";
import type { PiiSafeDynamicKnowledge } from "@/lib/validation/schemas";
import type { BroadcastCategory, DemoFaultMode } from "@/types/cuak";

export interface RegionContextInput {
  allowedKabupatenIds: string[];
  kabupatenId: string;
  kecamatanId: string;
  useRadiusFilter: boolean;
  radiusKm: number;
  radiusCenterLat: number;
  radiusCenterLng: number;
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

export function assertNoPiiInString(serializedPrompt: string): void {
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

  const lowerPrompt = serializedPrompt.toLowerCase();
  for (const member of SIMULATED_MEMBERS) {
    if (lowerPrompt.includes(member.displayName.toLowerCase())) {
      throw new PiiLeakDetectedError(
        "Terdeteksi nama anggota warga pada payload AI."
      );
    }
  }
  for (const circle of SIMULATED_FAMILY_CIRCLES) {
    if (lowerPrompt.includes(circle.code.toLowerCase())) {
      throw new PiiLeakDetectedError(
        "Terdeteksi kode lingkaran keluarga pada payload AI."
      );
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
