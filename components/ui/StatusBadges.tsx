import {
  BroadcastWaveIcon,
  CheckMarkIcon,
  HistoryClockIcon,
  RadarMapIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
  VolcanoHazardIcon,
} from "@/components/ui/Icons";
import type {
  GeoRiskStatus,
  LocationFreshness,
  MagmaAlertLevel,
  SafetyStatus,
  SmsDeliveryState,
} from "@/types/cuak";

export function SafetyStatusBadge({
  status,
  size = "sm",
}: {
  status: SafetyStatus;
  size?: "sm" | "lg";
}) {
  const boxClass =
    size === "lg"
      ? "gap-2 rounded-xl px-3.5 py-1.5 text-sm font-bold shadow-xs"
      : "gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold";
  const iconClass = size === "lg" ? "h-4 w-4 shrink-0" : "h-3.5 w-3.5 shrink-0";

  if (status === "sos") {
    return (
      <span className={`inline-flex items-center border border-status-sos/25 bg-status-sos-soft text-status-sos ${boxClass}`}>
        <SosBeaconIcon className={iconClass} />
        <span>SOS Aktif</span>
      </span>
    );
  }

  if (status === "safe") {
    return (
      <span className={`inline-flex items-center border border-status-safe/25 bg-status-safe-soft text-status-safe ${boxClass}`}>
        <ShieldCheckIcon className={iconClass} />
        <span>Aman Terkonfirmasi</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center border border-status-warn/25 bg-status-warn-soft text-status-warn ${boxClass}`}>
      <UnconfirmedQuestionIcon className={iconClass} />
      <span>Belum Terkonfirmasi</span>
    </span>
  );
}

export function FreshnessBadge({
  freshness,
  size = "sm",
}: {
  freshness: LocationFreshness;
  size?: "sm" | "lg";
}) {
  const boxClass =
    size === "lg"
      ? "gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs"
      : "gap-1 rounded-md px-2 py-0.5 text-xs font-medium";
  const iconClass = size === "lg" ? "h-3.5 w-3.5 shrink-0" : "h-3 w-3 shrink-0";

  if (freshness === "current") {
    return (
      <span className={`inline-flex items-center border border-status-safe/20 bg-status-safe-soft text-status-safe ${boxClass}`}>
        <HistoryClockIcon className={iconClass} />
        <span>GPS Terkini</span>
      </span>
    );
  }

  if (freshness === "stale") {
    return (
      <span className={`inline-flex items-center border border-status-stale/25 bg-status-stale-soft text-status-stale ${boxClass}`}>
        <HistoryClockIcon className={iconClass} />
        <span>Lokasi Basi (&gt;30m)</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center border border-status-stale/30 bg-status-stale-soft text-status-stale ${boxClass}`}>
      <HistoryClockIcon className={iconClass} />
      <span>Lokasi Tidak Tersedia</span>
    </span>
  );
}

export function GeoRiskBadge({ risk }: { risk: GeoRiskStatus }) {
  if (risk === "exposed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-primary-strong/25 bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">
        <VolcanoHazardIcon className="h-3 w-3 shrink-0" />
        <span>Terpapar Zona Bahaya</span>
      </span>
    );
  }

  if (risk === "outside_mapped_zone") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 text-xs font-medium text-ink">
        <RadarMapIcon className="h-3 w-3 shrink-0" />
        <span>Di Luar Zona Terpetakan</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-status-stale/25 bg-status-stale-soft px-2 py-0.5 text-xs font-medium text-status-stale">
      <UnconfirmedQuestionIcon className="h-3 w-3 shrink-0" />
      <span>Paparan Belum Diketahui</span>
    </span>
  );
}

export function MagmaLevelBadge({
  level,
  size = "sm",
}: {
  level: MagmaAlertLevel;
  size?: "sm" | "lg";
}) {
  const map: Record<
    MagmaAlertLevel,
    { label: string; className: string }
  > = {
    awas: {
      label: "Level IV Awas",
      className: "border-status-sos/30 bg-status-sos-soft text-status-sos",
    },
    siaga: {
      label: "Level III Siaga",
      className: "border-primary-strong/30 bg-primary-soft text-primary-strong",
    },
    waspada: {
      label: "Level II Waspada",
      className: "border-status-warn/30 bg-status-warn-soft text-status-warn",
    },
    normal: {
      label: "Level I Normal",
      className: "border-status-safe/30 bg-status-safe-soft text-status-safe",
    },
  };

  const entry = map[level];
  const sizeClass =
    size === "lg"
      ? "gap-2 rounded-xl px-3.5 py-1.5 text-sm font-bold shadow-xs"
      : "gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold";
  return (
    <span
      className={`inline-flex items-center border ${sizeClass} ${entry.className}`}
    >
      <VolcanoHazardIcon className={size === "lg" ? "h-4 w-4 shrink-0" : "h-3 w-3 shrink-0"} />
      <span>{entry.label}</span>
    </span>
  );
}

export function SmsDeliveryBadge({ state }: { state: SmsDeliveryState }) {
  const map: Record<
    SmsDeliveryState,
    { label: string; className: string; icon: typeof CheckMarkIcon }
  > = {
    delivered: {
      label: "Delivered (Bukti Tersedia)",
      className: "border-status-safe/25 bg-status-safe-soft text-status-safe",
      icon: CheckMarkIcon,
    },
    sent: {
      label: "Sent (Dikirim Gateway)",
      className: "border-primary-strong/25 bg-primary-soft text-primary-strong",
      icon: BroadcastWaveIcon,
    },
    accepted: {
      label: "Queued / Accepted",
      className: "border-status-warn/25 bg-status-warn-soft text-status-warn",
      icon: HistoryClockIcon,
    },
    failed: {
      label: "Failed (Gagal)",
      className: "border-status-sos/25 bg-status-sos-soft text-status-sos",
      icon: SosBeaconIcon,
    },
    unknown: {
      label: "Unknown",
      className: "border-status-stale/25 bg-status-stale-soft text-status-stale",
      icon: UnconfirmedQuestionIcon,
    },
  };

  const entry = map[state];
  const Icon = entry.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${entry.className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{entry.label}</span>
    </span>
  );
}
