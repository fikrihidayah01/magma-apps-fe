import {
  OPERATIONAL_FAMILY_CIRCLES,
  OPERATIONAL_MEMBERS,
} from "@/lib/data/operatorFamilies";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";
import type {
  BroadcastBatchRecord,
  BroadcastCategory,
  MagmaHazardRecord,
} from "@/types/cuak";

export {
  OPERATIONAL_FAMILY_CIRCLES,
  OPERATIONAL_MEMBERS,
  OPERATIONAL_REGIONS,
};

export const OPERATIONAL_MAGMA_HAZARDS: MagmaHazardRecord[] = [
  {
    id: "magma-sim-semeru",
    type: "volcano",
    title: "G. Semeru (Level III Siaga)",
    alertLevel: "siaga",
    kabupatenId: "kab-lumajang",
    latitude: -8.108,
    longitude: 112.922,
    recommendedRadiusKm: 8,
    summary:
      "Rekomendasi sektor tenggara sepanjang Besuk Kobokan sejauh 8 km.",
    sourceLabel: "MAGMA Indonesia (Referensi Lokal)",
    updatedAt: "2026-12-10T21:10:00+07:00",
    isSimulated: false,
  },
  {
    id: "magma-sim-landslide-lmj",
    type: "landslide",
    title: "Potensi Gerakan Tanah Pronojiwo",
    alertLevel: "waspada",
    kabupatenId: "kab-lumajang",
    latitude: -8.188,
    longitude: 112.952,
    recommendedRadiusKm: 3.5,
    summary:
      "Zona kerentanan gerakan tanah menengah hingga tinggi pada lereng perbukitan.",
    sourceLabel: "MAGMA Indonesia (Referensi Lokal)",
    updatedAt: "2026-12-10T20:45:00+07:00",
    isSimulated: false,
  },
  {
    id: "magma-sim-quake-mlg",
    type: "earthquake",
    title: "Gempa Selatan Malang M 4.8",
    alertLevel: "waspada",
    kabupatenId: "kab-malang",
    latitude: -8.295,
    longitude: 112.835,
    recommendedRadiusKm: 10,
    summary:
      "Episenter darat dangkal; tidak berpotensi tsunami.",
    sourceLabel: "MAGMA / BMKG (Referensi Lokal)",
    updatedAt: "2026-12-10T20:55:00+07:00",
    isSimulated: false,
  },
  {
    id: "magma-sim-merapi",
    type: "volcano",
    title: "G. Merapi (Level III Siaga)",
    alertLevel: "siaga",
    kabupatenId: "kab-sleman",
    latitude: -7.541,
    longitude: 110.446,
    recommendedRadiusKm: 7,
    summary:
      "Daerah potensi bahaya guguran lava dan awan panas guguran sektor selatan-barat daya.",
    sourceLabel: "MAGMA Indonesia (Referensi Lokal)",
    updatedAt: "2026-12-10T21:05:00+07:00",
    isSimulated: false,
  },
];

export const OPERATIONAL_BROADCAST_TEMPLATES: Record<
  BroadcastCategory,
  { label: string; defaultTitle: string; body: string }
> = {
  hazard_info: {
    label: "Informasi Bahaya",
    defaultTitle: "Pembaruan Status Bahaya Wilayah",
    body: "Informasi resmi: aktivitas geologi di sekitar wilayah Anda meningkat. Tetap pantau arahan petugas dan perbarui status di aplikasi CUAK.",
  },
  checkin_request: {
    label: "Permintaan Check-in",
    defaultTitle: "Permintaan Konfirmasi Kondisi Warga",
    body: "Mohon segera konfirmasi kondisi keselamatan Anda melalui aplikasi Find My CUAK atau balas status ke keluarga terdekat.",
  },
  evacuation_instruction: {
    label: "Instruksi Evakuasi Terverifikasi",
    defaultTitle: "Arahan Evakuasi Jalur Resmi",
    body: "Warga di zona terdampak dimohon menuju titik kumpul resmi kecamatan mengikuti arahan petugas lapangan.",
  },
  post_change: {
    label: "Perubahan Posko",
    defaultTitle: "Pembaruan Lokasi Posko Pengungsian",
    body: "Informasi lokasi posko diperbarui: layanan logistik dan pendataan dipusatkan di Balai Kecamatan terdekat.",
  },
};

export const INITIAL_OPERATIONAL_BROADCAST_BATCHES: BroadcastBatchRecord[] = [
  {
    id: "BATCH-SIM-002",
    createdAt: "2026-12-10T20:40:00+07:00",
    operatorName: "Operator PVMBG Lumajang",
    regionLabel: "Kab. Lumajang (Kec. Pronojiwo & Candipuro)",
    internalTitle: "Permintaan Check-in Dampak Abu Vulkanik",
    category: "checkin_request",
    messageBody:
      "Mohon warga di sekitar Kec. Pronojiwo segera memperbarui status keselamatan di Find My CUAK.",
    targetCount: 3,
    summary: {
      accepted: 0,
      sent: 1,
      delivered: 1,
      failed: 1,
      unknown: 0,
    },
    recipients: [
      {
        recipientId: "usr-02",
        displayName: "Warga S-02",
        maskedPhone: "+62 813-****-0102",
        freshness: "current",
        state: "delivered",
      },
      {
        recipientId: "usr-03",
        displayName: "Warga S-03",
        maskedPhone: "+62 815-****-0103",
        freshness: "current",
        state: "sent",
        reason: "Diteruskan gateway httpSMS, menunggu laporan operator seluler.",
      },
      {
        recipientId: "usr-07",
        displayName: "Warga S-07",
        maskedPhone: "+62 818-****-0107",
        freshness: "current",
        state: "failed",
        reason: "Sinyal HP gateway terputus sementara saat antrean akhir.",
      },
    ],
    gatewayMode: "simulation",
    isSimulated: false,
    allowedKabupatenIds: ["kab-lumajang", "kab-malang"],
    operatorId: "op-sim-lmj-01",
  },
  {
    id: "BATCH-SIM-001",
    createdAt: "2026-12-10T19:15:00+07:00",
    operatorName: "Operator PVMBG Lumajang",
    regionLabel: "Kab. Lumajang (Semua Kecamatan)",
    internalTitle: "Peringatan Kesiapsiagaan Awal",
    category: "hazard_info",
    messageBody:
      "Informasi kesiapsiagaan: hindari alur sungai berhulu di lereng gunung dan ikuti pembaruan MAGMA Indonesia.",
    targetCount: 2,
    summary: {
      accepted: 1,
      sent: 0,
      delivered: 1,
      failed: 0,
      unknown: 0,
    },
    recipients: [
      {
        recipientId: "usr-02",
        displayName: "Warga S-02",
        maskedPhone: "+62 813-****-0102",
        freshness: "current",
        state: "delivered",
      },
      {
        recipientId: "usr-04",
        displayName: "Warga S-04",
        maskedPhone: "+62 815-****-0103",
        freshness: "current",
        state: "accepted",
        reason: "Diterima antrean gateway httpSMS (belum bukti tiba).",
      },
    ],
    gatewayMode: "simulation",
    isSimulated: false,
    allowedKabupatenIds: ["kab-lumajang", "kab-malang"],
    operatorId: "op-sim-lmj-01",
  },
];
