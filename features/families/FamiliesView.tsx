"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRightIcon } from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import { Select, type SelectOption } from "@/components/ui/Select";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "@/components/ui/StateViews";
import { SafetyStatusBadge } from "@/components/ui/StatusBadges";
import { useConsole } from "@/features/console/ConsoleContext";
import {
  formatTimeWib,
  getFamilyPriorityWeight,
  getLatestTimestamp,
} from "@/lib/geo/hazardMath";

type FamilyStatusFilter = "all" | "sos" | "unconfirmed" | "safe" | "stale";

const PAGE_SIZE = 4;

const GLASS_TABLE_WRAPPER =
  "cuak-liquid-glass-sub overflow-hidden rounded-xl border border-white/85 shadow-[0_6px_18px_-6px_rgba(17,26,74,0.10),inset_0_1px_0_rgba(255,255,255,0.92)]";
const GLASS_THEAD_ROW =
  "bg-white/60 text-xs font-semibold text-navy backdrop-blur-md [&>th]:border-b [&>th]:border-r [&>th]:border-navy/[0.08] [&>th]:px-3.5 [&>th]:py-2.5 [&>th:last-child]:border-r-0";
const GLASS_TBODY =
  "bg-white/25 [&>tr>td]:border-b [&>tr>td]:border-r [&>tr>td]:border-navy/[0.07] [&>tr>td]:px-3.5 [&>tr>td]:py-3 [&>tr>td:last-child]:border-r-0 [&>tr:last-child>td]:border-b-0";

export function FamiliesView({
  initialStatus = "all",
}: {
  initialStatus?: FamilyStatusFilter;
}) {
  const {
    filteredFamilies,
    resetRegionFilter,
    activeRegionLabel,
    isLoading,
    isRefreshing,
    error,
    isStale,
    dataSource,
    refreshData,
    familiesCursor,
    loadMoreFamilies,
  } = useConsole();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<FamilyStatusFilter>(initialStatus);
  const [currentPage, setCurrentPage] = useState(1);

  const sortedAndFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return [...filteredFamilies]
      .filter((entry) => {
        if (q) {
          const matchesQuery =
            entry.circle.name.toLowerCase().includes(q) ||
            entry.circle.code.toLowerCase().includes(q) ||
            entry.circle.homeKecamatanName.toLowerCase().includes(q);
          if (!matchesQuery) return false;
        }

        if (statusFilter === "stale") {
          return entry.breakdownCountsKnown !== false && entry.staleCount > 0;
        }
        if (statusFilter !== "all") {
          return entry.derivedStatus === statusFilter;
        }
        return true;
      })
      .sort((a, b) => {
        const diff =
          getFamilyPriorityWeight(a.derivedStatus) -
          getFamilyPriorityWeight(b.derivedStatus);
        if (diff !== 0) return diff;
        return b.staleCount - a.staleCount;
      });
  }, [filteredFamilies, searchQuery, statusFilter]);

  const statusOptions: SelectOption<FamilyStatusFilter>[] = [
    { value: "all", label: `Semua Status (${filteredFamilies.length})` },
    { value: "sos", label: "SOS Aktif" },
    { value: "unconfirmed", label: "Belum Terkonfirmasi" },
    { value: "safe", label: "Aman Terkonfirmasi" },
    { value: "stale", label: "Memiliki GPS Basi / Kosong" },
  ];

  const totalPages = Math.max(
    1,
    Math.ceil(sortedAndFiltered.length / PAGE_SIZE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginated = sortedAndFiltered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const showInitialLoading =
    dataSource === "live" && isLoading && filteredFamilies.length === 0;
  const showInitialError =
    dataSource === "live" &&
    Boolean(error) &&
    filteredFamilies.length === 0 &&
    !isLoading;

  return (
    <div className="relative space-y-6">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="absolute top-40 right-12 h-80 w-80 rounded-full bg-orange-300/15 blur-3xl" />
        <div className="absolute bottom-16 left-1/3 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />
        <div className="absolute right-1/4 bottom-0 h-72 w-72 rounded-full bg-indigo-300/15 blur-3xl" />
      </div>

      <div>
        <h1 className="text-2xl font-bold text-navy">
          Monitoring Family Circle
        </h1>
        <p className="mt-1 text-sm text-muted">
          Urutan prioritas otomatis menampilkan keluarga dengan <strong>SOS aktif</strong> terlebih dahulu, lalu <strong>belum terkonfirmasi</strong>. Cakupan: {activeRegionLabel}.
        </p>
      </div>

      {/* Filters */}
      <section className="cuak-liquid-glass relative z-20 p-4 sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="family-search"
              className="block text-xs font-semibold text-navy"
            >
              Cari ID atau Nama Family Circle
            </label>
            <input
              id="family-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Contoh: FC-LMJ-01 atau Pronojiwo"
              className="cuak-glass-input mt-1 min-h-11 w-full px-3.5 text-sm text-navy placeholder:text-muted"
            />
          </div>

          <RegionScopeControls
            idPrefix="families"
            variant="glass"
            layout="row"
            showLabels
            onChange={() => setCurrentPage(1)}
          />

          <div className="w-full sm:w-60 xl:w-56">
            <label
              htmlFor="family-status-filter"
              className="block text-xs font-semibold text-navy"
            >
              Filter Status Keluarga
            </label>
            <Select<FamilyStatusFilter>
              id="family-status-filter"
              value={statusFilter}
              options={statusOptions}
              onChange={(value) => {
                setStatusFilter(value);
                setCurrentPage(1);
              }}
              variant="glass"
              className="mt-1 w-full"
            />
          </div>
        </div>
      </section>

      {showInitialLoading ? (
        <LoadingPanel label="Memuat daftar Family Circle..." />
      ) : showInitialError ? (
        <ErrorPanel
          title="Gagal memuat daftar Family Circle"
          message={error ?? "Layanan backend gagal merespons."}
          onRetry={refreshData}
        />
      ) : (
        <>
          {isStale && error ? (
            <div
              role="status"
              className="cuak-liquid-glass cuak-glass-tone-warn flex flex-col gap-2 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-ink">
                <strong className="text-status-warn">Data terakhir:</strong>{" "}
                {error}
              </p>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={refreshData}
                className="cuak-liquid-btn inline-flex min-h-10 shrink-0 items-center px-3.5 text-xs font-semibold text-navy"
              >
                {isRefreshing ? "Menyegarkan..." : "Muat Ulang"}
              </button>
            </div>
          ) : null}

          {dataSource === "live" && statusFilter === "stale" ? (
            <div
              role="status"
              className="cuak-liquid-glass p-3.5 text-xs text-muted"
            >
              Ringkasan daftar server tidak menyertakan rincian GPS basi per keluarga. Buka detail Family Circle atau lihat kolom GPS Basi pada Dasbor per kecamatan.
            </div>
          ) : null}

          {paginated.length === 0 ? (
            <div className="space-y-3">
              <EmptyPanel
                variant="glass"
                title="Tidak ada Family Circle yang cocok"
                description="Ubah kata kunci pencarian, status filter, atau reset filter wilayah global."
                actionLabel="Reset Semua Filter"
                onAction={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setCurrentPage(1);
                  resetRegionFilter();
                }}
              />
              {dataSource === "live" && familiesCursor !== null ? (
                <div className="cuak-liquid-glass flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted">
                  <span>
                    Masih ada Family Circle lain di server yang belum dimuat pada halaman ini.
                  </span>
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void loadMoreFamilies()}
                    className="cuak-liquid-btn inline-flex min-h-10 items-center px-4 font-semibold text-primary-strong disabled:opacity-45"
                  >
                    {isRefreshing ? "Memuat..." : "Muat Halaman Berikutnya"}
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <section className="cuak-liquid-glass p-4 sm:p-5">
              <div className={GLASS_TABLE_WRAPPER}>
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className={GLASS_THEAD_ROW}>
                        <th>Family Circle</th>
                        <th>Status Keluarga</th>
                        <th>Terpantau</th>
                        <th className="text-status-sos">SOS</th>
                        <th className="text-status-warn">Belum</th>
                        <th className="text-status-safe">Aman</th>
                        <th className="text-status-stale">GPS Basi</th>
                        <th>Update Terakhir</th>
                        <th className="text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className={GLASS_TBODY}>
                      {paginated.map((entry) => {
                        const isSos = entry.derivedStatus === "sos";
                        const unknownCounts = entry.breakdownCountsKnown === false;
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
                              {entry.circle.hasOutOfScopeMembers ? (
                                <p className="mt-1 text-[11px] font-semibold text-status-warn">
                                  Sebagian anggota di luar cakupan izin (tidak dapat dianggap aman penuh).
                                </p>
                              ) : null}
                            </td>
                            <td>
                              <SafetyStatusBadge status={entry.derivedStatus} />
                            </td>
                            <td className="font-mono text-xs tabular-nums">
                              {entry.visibleMemberCount ?? entry.visibleMembers.length} anggota
                            </td>
                            <td className="font-mono font-bold tabular-nums text-status-sos">
                              {unknownCounts ? "-" : entry.sosCount}
                            </td>
                            <td className="font-mono font-semibold tabular-nums text-status-warn">
                              {unknownCounts ? "-" : entry.unconfirmedCount}
                            </td>
                            <td className="font-mono font-semibold tabular-nums text-status-safe">
                              {unknownCounts ? "-" : entry.safeCount}
                            </td>
                            <td className="font-mono tabular-nums text-status-stale">
                              {unknownCounts ? "-" : entry.staleCount}
                            </td>
                            <td className="font-mono text-xs text-muted">
                              {formatTimeWib(
                                getLatestTimestamp(entry.circle, entry.visibleMembers)
                              )}
                            </td>
                            <td className="text-right">
                              <Link
                                href={`/families/${entry.circle.id}`}
                                className={`inline-flex min-h-10 items-center gap-1.5 px-3.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-navy ${
                                  isSos
                                    ? "cuak-liquid-btn-sos text-status-sos"
                                    : "cuak-liquid-btn text-navy hover:text-primary-strong"
                                }`}
                              >
                                <span>Detail Anggota</span>
                                <ArrowUpRightIcon className="h-3.5 w-3.5 shrink-0" />
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-navy/[0.08] pt-4 text-xs text-muted">
                <span>
                  Halaman {safePage} dari {totalPages} ({sortedAndFiltered.length} Family Circle)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {familiesCursor ? (
                    <button
                      type="button"
                      disabled={isRefreshing}
                      onClick={() => void loadMoreFamilies()}
                      className="cuak-liquid-btn inline-flex min-h-10 items-center px-4 font-semibold text-primary-strong disabled:opacity-45"
                    >
                      {isRefreshing ? "Memuat..." : "Muat Halaman Berikutnya"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="cuak-liquid-btn inline-flex min-h-10 items-center px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="cuak-liquid-btn inline-flex min-h-10 items-center px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
