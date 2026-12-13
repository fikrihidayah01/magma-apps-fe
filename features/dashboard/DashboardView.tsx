"use client";

import Link from "next/link";
import { SosBeaconIcon } from "@/components/ui/Icons";
import { ErrorPanel, LoadingPanel } from "@/components/ui/StateViews";
import { useConsole } from "@/features/console/ConsoleContext";
import { DashboardKpiStrip } from "@/features/dashboard/DashboardKpiStrip";
import { DashboardOverviewMap } from "@/features/dashboard/DashboardOverviewMap";
import { DashboardTables } from "@/features/dashboard/DashboardTables";
import { MagmaStatusSummaryCard } from "@/features/dashboard/MagmaStatusSummaryCard";
import { SafetyProportionSection } from "@/features/dashboard/SafetyProportionSection";
import { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";

export function DashboardView() {
  const {
    allowedRegions,
    filter,
    setKecamatanId,
    setKabupatenId,
    resetRegionFilter,
    refreshTick,
    refreshNow,
    refreshData,
    uniqueFilteredMembers,
    filteredMembers,
    filteredFamilies,
    scopedHazards,
    activeRegionLabel,
    isLoading,
    isRefreshing,
    error,
    isStale,
    dataSource,
    dashboardSummary,
  } = useConsole();

  const magma = useMagmaData(refreshTick);

  const showInitialLoading = isLoading && !dashboardSummary;
  const showInitialError =
    Boolean(error) && !dashboardSummary && !isLoading;
  const showUnavailableSummary =
    !dashboardSummary && !isLoading && !error;

  const totalUniqueUsers = dashboardSummary?.kpi.users ?? 0;
  const sosUsers = dashboardSummary?.kpi.sos ?? 0;
  const unconfirmedUsers = dashboardSummary?.kpi.unconfirmed ?? 0;
  const safeUsers = dashboardSummary?.kpi.safe ?? 0;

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

      <div className="relative z-20 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">
            Overview Keselamatan Wilayah
          </h1>
          <p className="mt-1 text-sm text-muted">
            Cakupan aktif:{" "}
            <span className="font-semibold text-ink">{activeRegionLabel}</span>.
            Statistik dihitung berdasarkan lokasi GPS terakhir yang diizinkan.
          </p>
        </div>

        {filter.useRadiusFilter ? (
          <span className="inline-flex min-h-11 w-fit items-center rounded-xl border border-primary-strong/25 bg-primary-soft px-3 font-mono text-xs font-semibold whitespace-nowrap text-primary-strong">
            Radius {filter.radiusKm} km
          </span>
        ) : null}
      </div>

      {showInitialLoading ? (
        <LoadingPanel label="Memuat ringkasan operasional wilayah..." />
      ) : showInitialError ? (
        <ErrorPanel
          title="Gagal memuat data dasbor operator"
          message={error ?? "Layanan backend gagal merespons."}
          onRetry={refreshData}
        />
      ) : showUnavailableSummary ? (
        <ErrorPanel
          title="Ringkasan dasbor belum tersedia"
          message="Layanan backend belum mengembalikan ringkasan KPI untuk cakupan wilayah ini."
          onRetry={refreshData}
        />
      ) : (
        <>
          {isStale && error ? (
            <div
              role="status"
              className="cuak-liquid-glass cuak-glass-tone-warn flex flex-col gap-2 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-bold text-status-warn">
                  Menampilkan data terakhir (pembaruan gagal)
                </p>
                <p className="mt-0.5 text-ink">{error}</p>
              </div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={refreshData}
                className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center px-3.5 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
              >
                {isRefreshing ? "Menyegarkan..." : "Muat Ulang"}
              </button>
            </div>
          ) : null}

          <DashboardKpiStrip snapshot={dashboardSummary} />

          {sosUsers > 0 ? (
            <section
              aria-label="Perhatian prioritas SOS"
              className="cuak-liquid-glass cuak-glass-tone-critical flex flex-col gap-3 border border-status-sos/25 p-4 shadow-[0_6px_18px_-6px_rgba(185,28,28,0.16),inset_0_1.5px_0_rgba(255,255,255,0.9)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <SosBeaconIcon className="mt-0.5 h-5 w-5 shrink-0 text-status-sos" />
                <div>
                  <h2 className="text-sm font-bold text-status-sos">
                    Perhatian Prioritas: {sosUsers} pengguna berstatus SOS aktif dan {unconfirmedUsers} belum terkonfirmasi
                  </h2>
                  <p className="mt-0.5 text-xs text-ink">
                    Status SOS tetap dipertahankan meskipun GPS sudah basi (&gt;30 menit) hingga ditangani di aplikasi mobile.
                  </p>
                </div>
              </div>
              <Link
                href="/families?status=sos"
                className="cuak-liquid-btn-sos inline-flex min-h-11 shrink-0 items-center justify-center px-4 py-2 text-xs font-bold text-status-sos"
              >
                Lihat Daftar Prioritas
              </Link>
            </section>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch">
            <SafetyProportionSection
              totalUniqueUsers={totalUniqueUsers}
              sosUsers={sosUsers}
              unconfirmedUsers={unconfirmedUsers}
              safeUsers={safeUsers}
              onRefresh={refreshNow}
              onResetFilter={resetRegionFilter}
            />

            <MagmaStatusSummaryCard
              gunungApiDashboard={magma.gunungApiDashboard}
              statusDate={magma.statusDate}
              latestEarthquake={magma.latestEarthquake}
              combinedStatus={magma.combinedStatus}
              isLoading={magma.isLoading}
              isRefreshing={magma.isRefreshing}
              onRefresh={magma.refresh}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-3 xl:items-stretch">
            <div className="flex flex-col xl:col-span-1">
              <DashboardOverviewMap
                members={uniqueFilteredMembers}
                hazards={scopedHazards}
                filter={filter}
                magmaUnavailable={magma.combinedStatus.allUnavailable}
                onResetFilter={resetRegionFilter}
                magma={magma}
              />
            </div>

            <div className="flex flex-col xl:col-span-2">
              <DashboardTables
                allowedRegions={allowedRegions}
                filter={filter}
                filteredMembers={filteredMembers}
                filteredFamilies={filteredFamilies}
                dashboardDistricts={dashboardSummary?.districts}
                dataSource={dataSource}
                onSelectKecamatan={(kabId, kecId) => {
                  setKabupatenId(kabId);
                  setKecamatanId(kecId);
                }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
