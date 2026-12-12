"use client";

import Link from "next/link";
import { CloseXIcon } from "@/components/ui/Icons";
import {
  FreshnessBadge,
  GeoRiskBadge,
  MagmaLevelBadge,
  SafetyStatusBadge,
} from "@/components/ui/StatusBadges";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type {
  FamilyCircleRecord,
  FamilyMemberRecord,
  MagmaHazardRecord,
} from "@/types/cuak";

interface MapInspectorDrawerProps {
  selectedMember: FamilyMemberRecord | null;
  parentFamily: FamilyCircleRecord | null;
  selectedHazard: MagmaHazardRecord | null;
  magmaUnavailable: boolean;
  onClose: () => void;
}

export function MapInspectorDrawer({
  selectedMember,
  parentFamily,
  selectedHazard,
  magmaUnavailable,
  onClose,
}: MapInspectorDrawerProps) {
  return (
    <aside
      aria-label="Panel detail peta"
      className="w-80 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-11rem)] space-y-4 overflow-y-auto rounded-lg border border-border bg-surface/95 p-4 shadow-sm backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
        <h2 className="text-sm font-bold text-navy">Detail Peta &amp; Layer</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel detail"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-ink transition hover:border-navy hover:text-navy"
        >
          <CloseXIcon className="h-4 w-4" />
        </button>
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
          Detail Marker Warga Terpilih
        </h3>
        {selectedMember ? (
          <div className="space-y-2.5 text-sm">
            <p className="font-semibold text-navy">
              {selectedMember.displayName}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <SafetyStatusBadge status={selectedMember.safetyStatus} />
              <FreshnessBadge freshness={selectedMember.location.freshness} />
              <GeoRiskBadge risk={selectedMember.geoRisk} />
            </div>
            <p className="text-xs text-ink">
              {selectedMember.location.locationLabel}
            </p>
            <p className="font-mono text-xs text-muted">
              GPS:{" "}
              {selectedMember.location.latitude !== null &&
              selectedMember.location.longitude !== null
                ? `${selectedMember.location.latitude.toFixed(4)}, ${selectedMember.location.longitude.toFixed(4)} (±${selectedMember.location.accuracyMeters ?? "?"}m)`
                : "Tidak tersedia"}
            </p>
            <p className="font-mono text-xs text-muted">
              Update GPS: {formatTimeWib(selectedMember.location.recordedAt)}
            </p>
            {selectedMember.checkInNote ? (
              <p className="rounded-lg border border-border bg-canvas p-2.5 text-xs text-ink">
                Catatan check-in: {selectedMember.checkInNote}
              </p>
            ) : null}
            {parentFamily ? (
              <Link
                href={`/families/${parentFamily.id}`}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-navy transition hover:border-primary-strong hover:text-primary-strong"
              >
                Buka Detail {parentFamily.name}
              </Link>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted">
            Klik salah satu marker warga di peta untuk memeriksa detailnya.
          </p>
        )}
      </section>

      <section className="space-y-2 border-t border-border pt-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
          Info Layer Geohazard MAGMA
        </h3>
        {magmaUnavailable ? (
          <p className="text-xs text-status-warn">
            Layer bahaya tidak tersedia saat ini.
          </p>
        ) : selectedHazard ? (
          <div className="space-y-2">
            <MagmaLevelBadge level={selectedHazard.alertLevel} />
            <p className="text-sm font-semibold text-navy">
              {selectedHazard.title}
            </p>
            <p className="text-xs text-ink">{selectedHazard.summary}</p>
            <p className="font-mono text-[11px] text-muted">
              Sumber: {selectedHazard.sourceLabel}
            </p>
            <p className="font-mono text-[11px] text-muted">
              Pembaruan: {formatTimeWib(selectedHazard.updatedAt)}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted">
            Tidak ada data bahaya untuk wilayah yang dipilih.
          </p>
        )}
      </section>
    </aside>
  );
}
