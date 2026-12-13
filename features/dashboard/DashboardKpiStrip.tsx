"use client";

import {
  DashboardGridIcon,
  FamilyCircleIcon,
  HistoryClockIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
} from "@/components/ui/Icons";
import { buildDashboardKpiViewModel } from "@/features/dashboard/dashboardKpiHelpers";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { OperatorDashboardSnapshot } from "@/types/cuak";

interface DashboardKpiStripProps {
  snapshot: OperatorDashboardSnapshot | null;
}

export function DashboardKpiStrip({ snapshot }: DashboardKpiStripProps) {
  const vm = buildDashboardKpiViewModel(snapshot);

  if (!vm.hasSnapshot) {
    return (
      <section
        aria-label="Ringkasan KPI keselamatan wilayah"
        role="status"
        className="rounded-lg border border-border bg-surface p-4 text-sm text-ink"
      >
        <p className="font-semibold text-navy">
          Ringkasan KPI belum tersedia
        </p>
        <p className="mt-1 text-xs text-muted">
          Data agregat Family Circle, pengguna unik, status keselamatan, dan telemetri GPS akan tampil setelah sinkronisasi backend berhasil.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Ringkasan KPI keselamatan wilayah"
      className="space-y-3"
    >
      <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-navy">
              Ringkasan Entitas &amp; Status Keselamatan
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Pengguna yang tergabung di beberapa grup dihitung sekali. Satu Family Circle dapat mencakup anggota di lebih dari satu kecamatan.
            </p>
          </div>
          {vm.asOf ? (
            <span className="rounded-md border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-muted">
              Snapshot: {formatTimeWib(vm.asOf)}
            </span>
          ) : null}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <div className="rounded-lg border border-border bg-canvas/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-navy">
              <span>Family Circle Unik</span>
              <FamilyCircleIcon className="h-4 w-4 shrink-0 text-navy" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-navy sm:text-[28px]">
              {vm.families}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Grup unik (dapat lintas kecamatan)
            </p>
          </div>

          <div className="rounded-lg border border-border bg-canvas/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-navy">
              <span>Pengguna Unik</span>
              <DashboardGridIcon className="h-4 w-4 shrink-0 text-navy" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-navy sm:text-[28px]">
              {vm.users}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Deduplikasi keanggotaan ganda
            </p>
          </div>

          <div
            className={`rounded-lg border p-3.5 ${
              (vm.sos ?? 0) > 0
                ? "border-status-sos/35 bg-status-sos-soft"
                : "border-border bg-surface"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-status-sos">
              <span>SOS Aktif</span>
              <SosBeaconIcon className="h-4 w-4 shrink-0 text-status-sos" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-status-sos sm:text-[28px]">
              {vm.sos}
            </p>
            <p className="mt-1 text-[11px] text-ink">
              Prioritas tanggap darurat
            </p>
          </div>

          <div className="rounded-lg border border-status-warn/30 bg-status-warn-soft p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-status-warn">
              <span>Belum Konfirmasi</span>
              <UnconfirmedQuestionIcon className="h-4 w-4 shrink-0 text-status-warn" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-status-warn sm:text-[28px]">
              {vm.unconfirmed}
            </p>
            <p className="mt-1 text-[11px] text-ink">
              Menunggu atau respons basi
            </p>
          </div>

          <div className="col-span-2 rounded-lg border border-status-safe/30 bg-status-safe-soft p-3.5 sm:col-span-1">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-status-safe">
              <span>Aman Terkonfirmasi</span>
              <ShieldCheckIcon className="h-4 w-4 shrink-0 text-status-safe" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-status-safe sm:text-[28px]">
              {vm.safe}
            </p>
            <p className="mt-1 text-[11px] text-ink">
              Check-in valid pada periode ini
            </p>
          </div>
        </div>

        <p className="mt-3 border-t border-border pt-2.5 text-xs text-muted">
          Jumlah status keselamatan eksklusif:{" "}
          <span className="font-mono font-semibold tabular-nums text-navy">
            {vm.sos} + {vm.unconfirmed} + {vm.safe} = {vm.exclusiveSafetyTotal}
          </span>{" "}
          pengguna unik.
        </p>
      </div>

      <div className="rounded-lg border border-status-stale/30 bg-status-stale-soft/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HistoryClockIcon className="h-4 w-4 shrink-0 text-status-stale" />
            <h2 className="text-sm font-semibold text-navy">
              Kesegaran Telemetri GPS (Terpisah dari Status Keselamatan)
            </h2>
          </div>
          <span className="text-[11px] font-medium text-status-stale">
            Dapat tumpang tindih dengan SOS, Belum Konfirmasi, atau Aman
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-status-stale">
              <span>GPS Basi (&gt;30 Menit)</span>
              <HistoryClockIcon className="h-4 w-4 shrink-0 text-status-stale" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-navy">
              {vm.gpsStale}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Lokasi terakhir berumur lebih dari 30 menit; tidak berarti perangkat offline atau aman.
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-status-stale">
              <span>Lokasi Tidak Tersedia</span>
              <UnconfirmedQuestionIcon className="h-4 w-4 shrink-0 text-status-stale" />
            </div>
            <p
              className={`mt-1.5 font-mono font-bold tabular-nums ${
                vm.locationUnknown === null
                  ? "text-base text-status-stale"
                  : "text-2xl text-navy"
              }`}
            >
              {vm.locationUnknownText}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {vm.locationUnknown === null
                ? "Metrik lokasi tidak tersedia belum dilaporkan oleh backend pada snapshot ini."
                : "Pengguna belum memiliki koordinat GPS valid sehingga tidak dapat ditarget via filter lokasi."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
