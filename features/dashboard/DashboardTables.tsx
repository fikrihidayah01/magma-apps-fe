"use client";

import Link from "next/link";
import { ArrowUpRightIcon, ExpandDiagonalIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { SafetyStatusBadge } from "@/components/ui/StatusBadges";
import type { ScopedFamilyView } from "@/features/console/ConsoleContext";
import { CardTitleWithInfo } from "@/features/dashboard/CardTitleWithInfo";
import {
  formatTimeWib,
  getFamilyPriorityWeight,
  getLatestTimestamp,
  getUniqueMembers,
} from "@/lib/geo/hazardMath";
import type {
  FamilyMemberRecord,
  KabupatenOption,
  OperatorDataSourceMode,
  OperatorMonitoringCounts,
  RegionFilterState,
} from "@/types/cuak";

interface DashboardTablesProps {
  allowedRegions: KabupatenOption[];
  filter: RegionFilterState;
  filteredMembers: FamilyMemberRecord[];
  filteredFamilies: ScopedFamilyView[];
  dashboardDistricts?: Record<string, OperatorMonitoringCounts>;
  dataSource?: OperatorDataSourceMode;
  onSelectKecamatan: (kabupatenId: string, kecamatanId: string) => void;
}

const GLASS_TABLE_WRAPPER =
  "cuak-liquid-glass-sub mt-4 overflow-hidden rounded-xl border border-white/85 shadow-[0_6px_18px_-6px_rgba(17,26,74,0.10),inset_0_1px_0_rgba(255,255,255,0.92)]";
const GLASS_THEAD_ROW =
  "bg-white/60 text-xs font-semibold text-navy backdrop-blur-md [&>th]:border-b [&>th]:border-r [&>th]:border-navy/[0.08] [&>th]:px-3.5 [&>th]:py-2.5 [&>th:last-child]:border-r-0";
const GLASS_TBODY =
  "bg-white/25 [&>tr>td]:border-b [&>tr>td]:border-r [&>tr>td]:border-navy/[0.07] [&>tr>td]:px-3.5 [&>tr>td]:py-3 [&>tr>td:last-child]:border-r-0 [&>tr:last-child>td]:border-b-0";

export function DashboardTables({
  allowedRegions,
  filter,
  filteredMembers,
  filteredFamilies,
  dashboardDistricts,
  dataSource = "simulation",
  onSelectKecamatan,
}: DashboardTablesProps) {
  const visibleRegions = allowedRegions.filter(
    (kab) => filter.kabupatenId === "all" || kab.id === filter.kabupatenId
  );

  const kecamatanRows = visibleRegions.flatMap((kab) =>
    kab.kecamatan
      .filter(
        (kec) => filter.kecamatanId === "all" || kec.id === filter.kecamatanId
      )
      .map((kec) => {
        if (dataSource === "live" && dashboardDistricts) {
          const dc = dashboardDistricts[kec.id];
          return {
            kabupatenId: kab.id,
            kabupatenName: kab.name,
            kecamatanId: kec.id,
            kecamatanName: kec.name,
            familyCount: dc?.families ?? 0,
            userCount: dc?.users ?? 0,
            safeCount: dc?.safe ?? 0,
            sosCount: dc?.sos ?? 0,
            unconfirmedCount: dc?.unconfirmed ?? 0,
            staleCount: dc?.gpsStale ?? 0,
          };
        }

        const membersInKec = getUniqueMembers(
          filteredMembers.filter((m) => m.location.kecamatanId === kec.id)
        );
        const familiesInKec = filteredFamilies.filter((entry) =>
          entry.visibleMembers.some((m) => m.location.kecamatanId === kec.id)
        );

        return {
          kabupatenId: kab.id,
          kabupatenName: kab.name,
          kecamatanId: kec.id,
          kecamatanName: kec.name,
          familyCount: familiesInKec.length,
          userCount: membersInKec.length,
          safeCount: membersInKec.filter((m) => m.safetyStatus === "safe").length,
          sosCount: membersInKec.filter((m) => m.safetyStatus === "sos").length,
          unconfirmedCount: membersInKec.filter(
            (m) => m.safetyStatus === "unconfirmed"
          ).length,
          staleCount: membersInKec.filter(
            (m) => m.location.freshness !== "current"
          ).length,
        };
      })
  );

  const priorityFamilies = [...filteredFamilies]
    .sort((a, b) => {
      const weightDiff =
        getFamilyPriorityWeight(a.derivedStatus) -
        getFamilyPriorityWeight(b.derivedStatus);
      if (weightDiff !== 0) return weightDiff;
      return b.staleCount - a.staleCount;
    })
    .slice(0, 5);
  const sosPriorityCount = priorityFamilies.filter(
    (entry) => entry.derivedStatus === "sos"
  ).length;

  return (
    <div className="flex h-full flex-col gap-5">
      <section className="cuak-liquid-glass shrink-0 p-4 sm:p-5">
        <CardTitleWithInfo
          title="Ringkasan Kondisi per Kecamatan"
          description="Satu Family Circle dapat muncul di lebih dari satu kecamatan jika anggotanya tersebar (subtotal kecamatan tidak selalu dapat dijumlahkan)."
        />

        {kecamatanRows.length === 0 ? (
          <p className="cuak-liquid-glass-sub mt-4 p-4 text-xs text-muted">
            Tidak ada kecamatan dalam cakupan filter wilayah saat ini.
          </p>
        ) : (
          <div className={GLASS_TABLE_WRAPPER}>
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className={GLASS_THEAD_ROW}>
                    <th>Kecamatan</th>
                    <th>Keluarga</th>
                    <th>Pengguna Unik</th>
                    <th className="text-status-sos">SOS</th>
                    <th className="text-status-warn">Belum Konfirmasi</th>
                    <th className="text-status-safe">Aman</th>
                    <th className="text-status-stale">GPS Basi/Kosong</th>
                    <th className="text-right">Fokus Wilayah</th>
                  </tr>
                </thead>
                <tbody className={GLASS_TBODY}>
                  {kecamatanRows.map((row) => (
                    <tr key={row.kecamatanId} className="transition hover:bg-white/55">
                      <td>
                        <p className="font-semibold text-navy">{row.kecamatanName}</p>
                        <p className="text-xs text-muted">{row.kabupatenName}</p>
                      </td>
                      <td className="font-mono tabular-nums">{row.familyCount}</td>
                      <td className="font-mono tabular-nums">{row.userCount}</td>
                      <td className="font-mono font-bold tabular-nums text-status-sos">
                        {row.sosCount}
                      </td>
                      <td className="font-mono font-semibold tabular-nums text-status-warn">
                        {row.unconfirmedCount}
                      </td>
                      <td className="font-mono font-semibold tabular-nums text-status-safe">
                        {row.safeCount}
                      </td>
                      <td className="font-mono tabular-nums text-status-stale">
                        {row.staleCount}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectKecamatan(row.kabupatenId, row.kecamatanId)
                          }
                          className="cuak-liquid-btn inline-flex min-h-11 items-center px-4 py-1.5 text-xs font-semibold text-navy hover:text-primary-strong"
                        >
                          Pilih Kecamatan
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section
        className={`cuak-liquid-glass flex flex-1 flex-col border-0 p-4 sm:p-5 ${
          sosPriorityCount > 0
            ? "cuak-glass-tone-critical shadow-[0_8px_22px_-8px_rgba(185,28,28,0.16)]"
            : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <CardTitleWithInfo
            title="Antrean Prioritas Family Circle"
            description="Diurutkan otomatis menurut tingkat kegawatan (SOS aktif, belum konfirmasi, dan lokasi GPS basi)."
            badge={
              sosPriorityCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-status-sos/30 bg-status-sos-soft px-2.5 py-0.5 text-[11px] font-bold text-status-sos">
                  <SosBeaconIcon className="h-3 w-3 shrink-0" />
                  <span>{sosPriorityCount} SOS Aktif</span>
                </span>
              ) : undefined
            }
            className="flex-1"
          />
          <Link
            href="/families"
            aria-label="Semua Family Circle"
            title="Semua Family Circle"
            className="cuak-liquid-btn inline-flex h-9 w-9 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy"
          >
            <ExpandDiagonalIcon className="h-[18px] w-[18px]" />
          </Link>
        </div>

        {priorityFamilies.length === 0 ? (
          <p className="cuak-liquid-glass-sub mt-4 p-4 text-xs text-muted">
            Tidak ada Family Circle pada filter wilayah saat ini.
          </p>
        ) : (
          <div className={`${GLASS_TABLE_WRAPPER} flex-1`}>
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className={GLASS_THEAD_ROW}>
                    <th>Family Circle</th>
                    <th>Status Ringkas</th>
                    <th>Terpantau</th>
                    <th>Lokasi Basi</th>
                    <th>Update Terakhir</th>
                    <th className="text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className={GLASS_TBODY}>
                  {priorityFamilies.map((entry) => {
                    const isSos = entry.derivedStatus === "sos";
                    return (
                      <tr
                        key={entry.circle.id}
                        className={
                          isSos
                            ? "bg-status-sos-soft/45 transition hover:bg-status-sos-soft/65"
                            : "transition hover:bg-white/55"
                        }
                      >
                        <td>
                          <p className="font-semibold text-navy">{entry.circle.name}</p>
                          <p className="font-mono text-xs text-muted">
                            {entry.circle.code} ({entry.circle.homeKecamatanName})
                          </p>
                        </td>
                        <td>
                          <SafetyStatusBadge status={entry.derivedStatus} />
                        </td>
                        <td className="font-mono text-xs">
                          {entry.visibleMemberCount ?? entry.visibleMembers.length}{" "}
                          anggota
                          {entry.circle.hasOutOfScopeMembers
                            ? dataSource === "live"
                              ? " (Sebagian di luar izin)"
                              : ` (+${entry.circle.outOfScopeCount} luar izin)`
                            : ""}
                        </td>
                        <td className="font-mono tabular-nums text-status-stale">
                          {entry.breakdownCountsKnown === false
                            ? "-"
                            : entry.staleCount}
                        </td>
                        <td className="font-mono text-xs text-muted">
                          {formatTimeWib(
                            getLatestTimestamp(entry.circle, entry.visibleMembers)
                          )}
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/families/${entry.circle.id}`}
                            aria-label={`Buka Detail ${entry.circle.name}`}
                            title={`Buka Detail ${entry.circle.name}`}
                            className={`inline-flex h-9 w-9 items-center justify-center focus-visible:outline-2 focus-visible:outline-navy ${
                              isSos
                                ? "cuak-liquid-btn-sos text-status-sos"
                                : "cuak-liquid-btn text-navy hover:text-primary-strong"
                            }`}
                          >
                            <ArrowUpRightIcon className="h-[18px] w-[18px]" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
