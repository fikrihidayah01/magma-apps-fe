import type { BroadcastCategory } from "@/types/cuak";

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
  aid_info: {
    label: "Informasi Bantuan",
    defaultTitle: "Informasi Bantuan & Layanan Warga",
    body: "Informasi bantuan resmi: koordinasi bantuan logistik, air bersih, dan layanan kesehatan tersedia melalui posko kecamatan dan petugas BPBD setempat.",
  },
};
