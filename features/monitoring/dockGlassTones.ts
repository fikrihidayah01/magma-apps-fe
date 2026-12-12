import type { useMyLocationCheck } from "@/features/monitoring/hooks/useMyLocationCheck";
import type {
  FamilyMemberRecord,
  LocationFreshness,
  MagmaAlertLevel,
  SafetyStatus,
} from "@/types/cuak";
import type {
  MagmaEarthquakeItem,
  MagmaVolcanoItem,
  MyLocationExposureResult,
} from "@/types/magma";

export type MonitoringDockCardId = "location" | "volcano" | "member";

export type DockGlassTone = "critical" | "high" | "warn" | "safe" | "neutral";

export const DOCK_GLASS_TONE_CLASS: Record<DockGlassTone, string> = {
  critical: "cuak-glass-tone-critical",
  high: "cuak-glass-tone-high",
  warn: "cuak-glass-tone-warn",
  safe: "cuak-glass-tone-safe",
  neutral: "cuak-glass-tone-neutral",
};

export const DOCK_GLASS_WATERMARK_CLASS: Record<DockGlassTone, string> = {
  critical: "text-status-sos/[0.11]",
  high: "text-primary/[0.13]",
  warn: "text-status-warn/[0.12]",
  safe: "text-status-safe/[0.11]",
  neutral: "text-navy/[0.08]",
};

export const VOLCANO_LEVEL_CIRCLE: Record<
  MagmaAlertLevel,
  { roman: string; label: string; className: string }
> = {
  awas: {
    roman: "IV",
    label: "Awas",
    className:
      "border-status-sos/45 bg-status-sos-soft/95 text-status-sos shadow-[0_6px_18px_-4px_rgba(220,38,38,0.28)]",
  },
  siaga: {
    roman: "III",
    label: "Siaga",
    className:
      "border-primary-strong/45 bg-primary-soft/95 text-primary-strong shadow-[0_6px_18px_-4px_rgba(236,101,43,0.28)]",
  },
  waspada: {
    roman: "II",
    label: "Waspada",
    className:
      "border-status-warn/45 bg-status-warn-soft/95 text-status-warn shadow-[0_6px_18px_-4px_rgba(217,119,6,0.26)]",
  },
  normal: {
    roman: "I",
    label: "Normal",
    className:
      "border-status-safe/45 bg-status-safe-soft/95 text-status-safe shadow-[0_6px_18px_-4px_rgba(22,163,74,0.25)]",
  },
};

export const MEMBER_STATUS_CIRCLE: Record<
  SafetyStatus,
  { label: string; className: string }
> = {
  sos: {
    label: "SOS Aktif",
    className:
      "border-status-sos/45 bg-status-sos-soft/95 text-status-sos shadow-[0_6px_18px_-4px_rgba(220,38,38,0.28)]",
  },
  unconfirmed: {
    label: "Belum Konf.",
    className:
      "border-status-warn/45 bg-status-warn-soft/95 text-status-warn shadow-[0_6px_18px_-4px_rgba(217,119,6,0.26)]",
  },
  safe: {
    label: "Aman",
    className:
      "border-status-safe/45 bg-status-safe-soft/95 text-status-safe shadow-[0_6px_18px_-4px_rgba(22,163,74,0.25)]",
  },
};

export function getFreshnessShortLabel(freshness: LocationFreshness): string {
  if (freshness === "current") return "GPS Terkini";
  if (freshness === "stale") return "GPS Basi (>30m)";
  return "GPS Kosong";
}

export const MONITORING_DOCK_CARD_TITLES: Record<MonitoringDockCardId, string> =
  {
    location: "Inspeksi Paparan Titik Peta",
    volcano: "Detail Aktivitas & Letusan Gunung Api (VAR / VEN)",
    member: "Detail Marker Warga & Gempa Terpilih",
  };

export function resolveDockCardTones({
  locationCheck,
  selectedMember,
  selectedVolcano,
  selectedEarthquake,
}: {
  locationCheck: ReturnType<typeof useMyLocationCheck>;
  selectedMember: FamilyMemberRecord | null;
  selectedVolcano: MagmaVolcanoItem | null;
  selectedEarthquake: MagmaEarthquakeItem | null;
}): Record<MonitoringDockCardId, DockGlassTone> {
  const { exposure, outOfBoundsError } = locationCheck;

  let locationTone: DockGlassTone = "neutral";
  if (outOfBoundsError) {
    locationTone = "warn";
  } else if (exposure?.volcano) {
    if (exposure.volcano.krbLevel >= 3) locationTone = "critical";
    else if (exposure.volcano.krbLevel === 2) locationTone = "high";
    else if (exposure.volcano.krbLevel >= 1) locationTone = "warn";
  } else if (exposure?.tsunami) {
    locationTone = "critical";
  } else if (exposure?.landslide) {
    if (/tinggi/i.test(exposure.landslide.level)) locationTone = "high";
    else if (/menengah/i.test(exposure.landslide.level)) locationTone = "warn";
  } else if (exposure?.earthquake || exposure?.volcanoAdvisory) {
    locationTone = "warn";
  }

  let volcanoTone: DockGlassTone = "neutral";
  if (selectedVolcano) {
    if (selectedVolcano.alertLevel === "awas") volcanoTone = "critical";
    else if (selectedVolcano.alertLevel === "siaga") volcanoTone = "high";
    else if (selectedVolcano.alertLevel === "waspada") volcanoTone = "warn";
    else volcanoTone = "safe";
  }

  let memberTone: DockGlassTone = "neutral";
  if (selectedMember) {
    if (selectedMember.safetyStatus === "sos") memberTone = "critical";
    else if (selectedMember.safetyStatus === "safe") memberTone = "safe";
    else memberTone = "warn";
  } else if (selectedEarthquake) {
    if (selectedEarthquake.tsunamiPotential || selectedEarthquake.magnitude >= 6) {
      memberTone = "critical";
    } else if (selectedEarthquake.magnitude >= 5) {
      memberTone = "high";
    } else {
      memberTone = "warn";
    }
  }

  return {
    location: locationTone,
    volcano: volcanoTone,
    member: memberTone,
  };
}

export interface LocationBadgeMeta {
  conditionLabel: string;
  levelLabel: string;
  detailLabel: string | null;
  className: string;
}

export function getLocationBadgeMeta(
  exposure: MyLocationExposureResult
): LocationBadgeMeta {
  if (exposure.volcano) {
    const krb = exposure.volcano.krbLevel;
    const className =
      krb >= 3
        ? "border-status-sos/35 bg-status-sos-soft text-status-sos"
        : krb === 2
          ? "border-primary-strong/35 bg-primary-soft text-primary-strong"
          : "border-status-warn/35 bg-status-warn-soft text-status-warn";
    return {
      conditionLabel: "Kawasan Rawan Bencana",
      levelLabel: `Level ${krb}`,
      detailLabel: exposure.volcano.volcanoName,
      className,
    };
  }
  if (exposure.tsunami) {
    return {
      conditionLabel: "Kawasan Rawan Bencana Tsunami",
      levelLabel: exposure.tsunami.level,
      detailLabel:
        exposure.tsunami.region ??
        (exposure.tsunami.year ? `Tahun ${exposure.tsunami.year}` : null),
      className: "border-status-sos/35 bg-status-sos-soft text-status-sos",
    };
  }
  if (exposure.landslide) {
    const high = /tinggi/i.test(exposure.landslide.level);
    return {
      conditionLabel: "Gerakan Tanah (Longsor)",
      levelLabel: exposure.landslide.level,
      detailLabel: exposure.landslide.zone
        ? `Zona ${exposure.landslide.zone}${exposure.landslide.region ? `, ${exposure.landslide.region}` : ""}`
        : exposure.landslide.region,
      className: high
        ? "border-primary-strong/35 bg-primary-soft text-primary-strong"
        : "border-status-warn/35 bg-status-warn-soft text-status-warn",
    };
  }
  if (exposure.earthquake) {
    return {
      conditionLabel: "Kawasan Rawan Bencana Gempabumi",
      levelLabel: exposure.earthquake.className,
      detailLabel: exposure.earthquake.krbId
        ? `Kode ${exposure.earthquake.krbId}`
        : null,
      className: "border-status-warn/35 bg-status-warn-soft text-status-warn",
    };
  }
  if (exposure.volcanoAdvisory) {
    return {
      conditionLabel: "Prakiraan Vulkanik (Non-KRB)",
      levelLabel: exposure.volcanoAdvisory.label,
      detailLabel: exposure.volcanoAdvisory.volcanoName,
      className: "border-status-warn/35 bg-status-warn-soft text-status-warn",
    };
  }
  return {
    conditionLabel: "Kawasan Rawan Bencana",
    levelLabel: "Di Luar Zona",
    detailLabel: "Tidak masuk zona KRB terpetakan",
    className: "border-white/80 bg-white/80 text-navy",
  };
}
