"use client";

import type { ComponentType, ReactNode } from "react";
import {
  FamilyCircleIcon,
  RadarMapIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
  VolcanoHazardIcon,
} from "@/components/ui/Icons";
import {
  DOCK_GLASS_TONE_CLASS,
  DOCK_GLASS_WATERMARK_CLASS,
  MEMBER_STATUS_CIRCLE,
  getFreshnessShortLabel,
  getLocationBadgeMeta,
  type DockGlassTone,
  type MonitoringDockCardId,
} from "@/features/monitoring/dockGlassTones";
import { VolcanoAlertGauge } from "@/features/monitoring/VolcanoAlertGauge";
import type { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";
import type { useMyLocationCheck } from "@/features/monitoring/hooks/useMyLocationCheck";
import type { FamilyMemberRecord } from "@/types/cuak";
import type { MagmaEarthquakeItem, MagmaVolcanoItem } from "@/types/magma";

export {
  DOCK_GLASS_TONE_CLASS,
  MONITORING_DOCK_CARD_TITLES,
  resolveDockCardTones,
  type DockGlassTone,
  type MonitoringDockCardId,
} from "@/features/monitoring/dockGlassTones";

const DOCK_CARD_ICONS: Record<
  MonitoringDockCardId,
  ComponentType<{ className?: string }>
> = {
  location: RadarMapIcon,
  volcano: VolcanoHazardIcon,
  member: FamilyCircleIcon,
};

interface MonitoringDockSummaryGridProps {
  expandedCard: MonitoringDockCardId | null;
  tones: Record<MonitoringDockCardId, DockGlassTone>;
  onToggleCard: (id: MonitoringDockCardId) => void;
  magma: ReturnType<typeof useMagmaData>;
  locationCheck: ReturnType<typeof useMyLocationCheck>;
  uniqueFilteredCount: number;
  selectedMember: FamilyMemberRecord | null;
  selectedVolcano: MagmaVolcanoItem | null;
  selectedEarthquake: MagmaEarthquakeItem | null;
}

function SummaryCard({
  cardId,
  title,
  tone,
  isOpen,
  onToggle,
  children,
}: {
  cardId: MonitoringDockCardId;
  title: string;
  tone: DockGlassTone;
  isOpen: boolean;
  onToggle: (id: MonitoringDockCardId) => void;
  children: ReactNode;
}) {
  const WatermarkIcon = DOCK_CARD_ICONS[cardId];

  return (
    <article
      className={`cuak-glass-panel ${DOCK_GLASS_TONE_CLASS[tone]} group relative flex h-56 min-w-0 flex-col overflow-hidden rounded-2xl transition duration-150 hover:-translate-y-0.5 md:pointer-events-auto xl:h-60 ${
        isOpen ? "ring-2 ring-navy/35" : ""
      }`}
    >
      <WatermarkIcon
        className={`pointer-events-none absolute -bottom-5 -left-5 z-0 h-32 w-32 -rotate-6 ${DOCK_GLASS_WATERMARK_CLASS[tone]}`}
      />

      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="monitoring-dock-detail-panel"
        title={isOpen ? "Klik untuk tutup detail" : "Klik untuk buka detail"}
        onClick={() => onToggle(cardId)}
        className="relative z-10 flex h-full w-full cursor-pointer flex-col p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-navy"
      >
        <h3 className="w-full truncate text-xs font-bold tracking-wide text-navy uppercase">
          {title}
        </h3>

        <div className="mt-2.5 flex w-full min-h-0 flex-1 flex-col items-start justify-start overflow-hidden text-left">
          {children}
        </div>

        <div className="mt-auto flex w-full items-center justify-end pt-1">
          <span className="cuak-liquid-btn pointer-events-none inline-flex items-center px-3 py-1 text-[11px] font-semibold text-navy opacity-100 md:translate-y-0.5 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100 md:group-focus-within:translate-y-0 md:group-focus-within:opacity-100">
            {isOpen ? "Klik untuk tutup detail" : "Klik untuk buka detail"}
          </span>
        </div>
      </button>
    </article>
  );
}

export function MonitoringDockSummaryGrid({
  expandedCard,
  tones,
  onToggleCard,
  magma,
  locationCheck,
  uniqueFilteredCount,
  selectedMember,
  selectedVolcano,
  selectedEarthquake,
}: MonitoringDockSummaryGridProps) {
  const { checkedLocation, exposure, isChecking, outOfBoundsError } =
    locationCheck;

  const locationBadge = exposure ? getLocationBadgeMeta(exposure) : null;
  const memberCircle = selectedMember
    ? MEMBER_STATUS_CIRCLE[selectedMember.safetyStatus]
    : null;
  const MemberStatusIcon = selectedMember
    ? selectedMember.safetyStatus === "sos"
      ? SosBeaconIcon
      : selectedMember.safetyStatus === "safe"
        ? ShieldCheckIcon
        : UnconfirmedQuestionIcon
    : null;

  return (
    <div
      role="region"
      aria-label="Ringkasan inspeksi peta"
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:pointer-events-none xl:grid-cols-3"
    >
      <SummaryCard
        cardId="location"
        title="Paparan Titik Peta"
        tone={tones.location}
        isOpen={expandedCard === "location"}
        onToggle={onToggleCard}
      >
        {outOfBoundsError ? (
          <span className="inline-block w-fit rounded-xl border border-status-warn/40 bg-status-warn-soft px-3.5 py-1.5 text-sm font-bold text-status-warn shadow-xs">
            Di Luar Batas Indonesia
          </span>
        ) : isChecking && !exposure ? (
          <p className="text-xs text-muted">Memeriksa paparan titik...</p>
        ) : checkedLocation ? (
          <div className="w-full space-y-1.5 text-xs">
            <p className="line-clamp-1 text-sm font-bold text-navy">
              {exposure?.regency || exposure?.province
                ? `${exposure.regency ?? "-"}, ${exposure.province ?? "-"}`
                : checkedLocation.label || "Titik Dipilih"}
            </p>
            {locationBadge ? (
              <div
                className={`flex w-full flex-col rounded-xl border px-3.5 py-2.5 shadow-xs ${locationBadge.className}`}
              >
                <span className="truncate text-xs font-semibold leading-tight">
                  {locationBadge.conditionLabel}
                </span>
                <span className="mt-0.5 text-xl font-extrabold leading-tight">
                  {locationBadge.levelLabel}
                </span>
                {locationBadge.detailLabel ? (
                  <span className="mt-0.5 truncate text-xs font-semibold opacity-90">
                    {locationBadge.detailLabel}
                  </span>
                ) : null}
              </div>
            ) : null}
            <p className="font-mono text-[11px] text-muted">
              {checkedLocation.lat.toFixed(4)}, {checkedLocation.lng.toFixed(4)}
            </p>
          </div>
        ) : (
          <div className="space-y-1 text-xs">
            <p className="text-sm font-bold text-navy">Belum ada titik dipilih</p>
            <p className="text-xs text-muted">Klik peta Indonesia untuk cek paparan.</p>
          </div>
        )}
      </SummaryCard>

      <SummaryCard
        cardId="volcano"
        title="Aktivitas Gunung Api"
        tone={tones.volcano}
        isOpen={expandedCard === "volcano"}
        onToggle={onToggleCard}
      >
        {selectedVolcano ? (
          <div className="flex w-full flex-col items-start gap-1 text-left">
            <p className="w-full truncate text-sm font-bold text-navy">
              G. {selectedVolcano.name} ({selectedVolcano.code})
            </p>
            <div className="flex w-full justify-center">
              <VolcanoAlertGauge alertLevel={selectedVolcano.alertLevel} />
            </div>
            <p className="w-full truncate text-[11px] text-muted">
              {selectedVolcano.regency}
              {magma.volcanoDetailLoading
                ? " | Memuat VAR..."
                : magma.volcanoDetail?.latestVar?.reportDate
                  ? ` | VAR ${magma.volcanoDetail.latestVar.reportDate}`
                  : ""}
            </p>
          </div>
        ) : (
          <div className="space-y-1 text-xs">
            <p className="text-sm font-bold text-navy">Belum ada gunung api</p>
            <p className="text-xs text-muted">Klik marker gunung api di peta.</p>
          </div>
        )}
      </SummaryCard>

      <SummaryCard
        cardId="member"
        title="Marker Warga & Gempa"
        tone={tones.member}
        isOpen={expandedCard === "member"}
        onToggle={onToggleCard}
      >
        {selectedMember && memberCircle && MemberStatusIcon ? (
          <div className="flex w-full flex-col items-start gap-1.5 text-left">
            <p className="w-full truncate text-sm font-bold text-navy">{selectedMember.displayName}</p>
            <div className="flex w-full justify-center py-0.5">
              <div
                aria-label={`Status ${memberCircle.label}`}
                className={`flex h-[84px] w-[84px] shrink-0 flex-col items-center justify-center rounded-full border-2 text-center ${memberCircle.className}`}
              >
                <MemberStatusIcon className="h-6 w-6 shrink-0" />
                <span className="mt-1 px-1 text-[11px] font-extrabold leading-tight uppercase">
                  {memberCircle.label}
                </span>
              </div>
            </div>
            <p className="w-full truncate text-[11px] text-muted">
              {getFreshnessShortLabel(selectedMember.location.freshness)} | {selectedMember.location.locationLabel}
            </p>
          </div>
        ) : selectedEarthquake ? (
          <div className="flex w-full flex-col items-start gap-1.5 text-left">
            <p className="w-full truncate text-sm font-bold text-navy">
              {selectedEarthquake.locationLabel || selectedEarthquake.title}
            </p>
            <div className="flex w-full justify-center py-0.5">
              <div
                className={`flex h-[84px] w-[84px] shrink-0 flex-col items-center justify-center rounded-full border-2 text-center ${
                  selectedEarthquake.tsunamiPotential
                    ? "border-status-sos/45 bg-status-sos-soft/95 text-status-sos shadow-[0_6px_18px_-4px_rgba(220,38,38,0.28)]"
                    : "border-status-safe/45 bg-status-safe-soft/95 text-status-safe shadow-[0_6px_18px_-4px_rgba(22,163,74,0.25)]"
                }`}
              >
                <span className="font-mono text-xl font-extrabold leading-none">
                  M{selectedEarthquake.magnitude.toFixed(1)}
                </span>
                <span className="mt-1 text-[10px] font-bold leading-none uppercase">
                  {selectedEarthquake.tsunamiPotential ? "Tsunami" : "Non-Tsunami"}
                </span>
              </div>
            </div>
            <p className="w-full truncate font-mono text-[11px] text-muted">
              Kedalaman {selectedEarthquake.depthKm} km
            </p>
          </div>
        ) : (
          <div className="space-y-1 text-xs">
            <p className="text-sm font-bold text-navy">Belum ada marker dipilih</p>
            <p className="text-xs text-muted">Klik marker warga ({uniqueFilteredCount}) atau gempa.</p>
          </div>
        )}
      </SummaryCard>
    </div>
  );
}
