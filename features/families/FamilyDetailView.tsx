"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowUpRightIcon } from "@/components/ui/Icons";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "@/components/ui/StateViews";
import {
  FreshnessBadge,
  GeoRiskBadge,
  SafetyStatusBadge,
} from "@/components/ui/StatusBadges";
import { useConsole, type ScopedFamilyView } from "@/features/console/ConsoleContext";
import {
  enrichMemberRegions,
  fetchOperatorFamilyDetail,
  toScopedFamilyView,
} from "@/features/families/services/operatorFamiliesService";
import {
  extractOperatorApiError,
  isOperatorRequestAborted,
} from "@/features/monitoring/services/operatorMonitoringService";
import {
  calculateMemberHazardDistances,
  formatDistanceKm,
} from "@/lib/geo/distanceCalc";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { MemberHazardDistance } from "@/types/cuak";

const MEMBER_CARD_TONE = {
  sos: "cuak-glass-tone-critical",
  unconfirmed: "cuak-glass-tone-warn",
  safe: "cuak-glass-tone-safe",
} as const;

export function FamilyDetailView({ familyId }: { familyId: string }) {
  const {
    filter,
    refreshTick,
    allowedRegions,
    scopedHazards,
  } = useConsole();

  const [liveFamily, setLiveFamily] = useState<ScopedFamilyView | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(true);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveNotFound, setLiveNotFound] = useState<boolean>(false);
  const [liveIsStale, setLiveIsStale] = useState<boolean>(false);
  const [reloadSeq, setReloadSeq] = useState<number>(0);
  const hasLoadedDetailRef = useRef<boolean>(false);
  const allowedRegionsRef = useRef(allowedRegions);

  useEffect(() => {
    allowedRegionsRef.current = allowedRegions;
  }, [allowedRegions]);

  const filterKabupatenId = filter.kabupatenId;
  const filterKecamatanId = filter.kecamatanId;
  const filterUseRadius = filter.useRadiusFilter;
  const filterRadiusKm = filterUseRadius ? filter.radiusKm : 8;
  const filterRadiusLat = filterUseRadius ? filter.radiusCenterLat : null;
  const filterRadiusLng = filterUseRadius ? filter.radiusCenterLng : null;

  const activeDetailFilter = useMemo(
    () => ({
      kabupatenId: filterKabupatenId,
      kecamatanId: filterKecamatanId,
      useRadiusFilter: filterUseRadius,
      radiusKm: filterRadiusKm,
      radiusCenterLat: filterRadiusLat,
      radiusCenterLng: filterRadiusLng,
    }),
    [filterKabupatenId, filterKecamatanId, filterUseRadius, filterRadiusKm, filterRadiusLat, filterRadiusLng]
  );

  const triggerReload = useCallback(() => {
    setReloadSeq((prev) => prev + 1);
  }, []);

  useEffect(() => {
    hasLoadedDetailRef.current = false;
  }, [familyId]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const loadDetail = async () => {
      await Promise.resolve();
      if (signal.aborted) return;
      setLiveLoading(true);
      setLiveNotFound(false);

      try {
        const detail = await fetchOperatorFamilyDetail(
          familyId,
          activeDetailFilter,
          signal,
          allowedRegionsRef.current
        );
        if (signal.aborted) return;
        hasLoadedDetailRef.current = true;
        setLiveFamily(toScopedFamilyView(detail.family, detail.members, { breakdownCountsKnown: true }));
        setLiveError(null);
        setLiveIsStale(false);
        setLiveNotFound(false);
      } catch (err: unknown) {
        if (signal.aborted || isOperatorRequestAborted(err)) return;
        const apiError = extractOperatorApiError(err, "Gagal memuat detail Family Circle.");
        if (apiError.status === 404 || apiError.status === 403 || apiError.status === 422) {
          hasLoadedDetailRef.current = false;
          setLiveFamily(null);
          setLiveNotFound(true);
          setLiveError(apiError.message);
          setLiveIsStale(false);
        } else {
          setLiveError(apiError.message);
          setLiveIsStale(hasLoadedDetailRef.current);
        }
      } finally {
        if (!signal.aborted) setLiveLoading(false);
      }
    };

    void loadDetail();
    return () => controller.abort();
  }, [familyId, activeDetailFilter, refreshTick, reloadSeq]);

  const familyView = useMemo(() => {
    if (!liveFamily || liveFamily.circle.id !== familyId) return undefined;
    return {
      ...liveFamily,
      visibleMembers: enrichMemberRegions(liveFamily.visibleMembers, allowedRegions),
    };
  }, [liveFamily, familyId, allowedRegions]);

  const distanceByMemberId = useMemo(() => {
    if (!familyView) return new Map<string, MemberHazardDistance>();
    const rows = calculateMemberHazardDistances(
      familyView.visibleMembers,
      scopedHazards
    );
    return new Map(rows.map((row) => [row.memberId, row]));
  }, [familyView, scopedHazards]);

  if (liveLoading && !familyView) {
    return (
      <div className="relative space-y-4">
        <LoadingPanel label="Memuat detail anggota Family Circle..." />
      </div>
    );
  }

  if (liveError && !liveNotFound && !familyView) {
    return (
      <div className="relative space-y-4">
        <ErrorPanel
          title="Gagal memuat detail Family Circle"
          message={liveError}
          onRetry={triggerReload}
        />
        <div className="flex justify-center">
          <Link
            href="/families"
            className="cuak-liquid-btn inline-flex min-h-11 items-center justify-center px-5 py-2 text-sm font-semibold text-navy hover:text-primary-strong"
          >
            Kembali ke Daftar Family Circle
          </Link>
        </div>
      </div>
    );
  }

  if (!familyView) {
    return (
      <div className="relative space-y-4">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-sky-300/20 blur-3xl" />
          <div className="absolute top-40 right-12 h-80 w-80 rounded-full bg-orange-300/15 blur-3xl" />
          <div className="absolute bottom-16 left-1/3 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />
          <div className="absolute right-1/4 bottom-0 h-72 w-72 rounded-full bg-indigo-300/15 blur-3xl" />
        </div>
        <EmptyPanel
          variant="glass"
          title="Family Circle tidak ditemukan atau di luar cakupan izin"
          description="Sesuai aturan privasi wilayah, operator hanya dapat membuka detail keluarga yang memiliki anggota dalam wilayah tugasnya."
        />
        <div className="flex justify-center">
          <Link
            href="/families"
            className="cuak-liquid-btn inline-flex min-h-11 items-center justify-center px-5 py-2 text-sm font-semibold text-navy hover:text-primary-strong"
          >
            Kembali ke Daftar Family Circle
          </Link>
        </div>
      </div>
    );
  }

  const { circle, visibleMembers, derivedStatus } = familyView;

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

      <section
        className={`cuak-liquid-glass flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 ${
          derivedStatus === "sos" ? "cuak-glass-tone-critical" : ""
        }`}
      >
        <div className="flex items-start gap-3.5">
          <Link
            href="/families"
            aria-label="Kembali ke Daftar Family Circle"
            title="Kembali ke Daftar Family Circle"
            className="cuak-liquid-btn inline-flex h-10 w-10 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy"
          >
            <ArrowLeftIcon className="h-[18px] w-[18px]" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-navy">{circle.name}</h1>
              <SafetyStatusBadge status={derivedStatus} />
            </div>
            <p className="mt-1 font-mono text-xs text-muted">
              Kode Grup: {circle.code} | Basis Wilayah: {circle.homeKecamatanName}
            </p>
          </div>
        </div>

        <Link
          href="/broadcast"
          className="cuak-liquid-btn-primary inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-navy"
        >
          <span>Siapkan Broadcast Wilayah</span>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0" />
        </Link>
      </section>

      {liveIsStale && liveError ? (
        <div
          role="status"
          className="cuak-liquid-glass cuak-glass-tone-warn flex flex-col gap-2 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-ink">
            <strong className="text-status-warn">Data terakhir:</strong>{" "}
            {liveError}
          </p>
          <button
            type="button"
            disabled={liveLoading}
            onClick={triggerReload}
            className="cuak-liquid-btn inline-flex min-h-10 shrink-0 items-center px-3.5 text-xs font-semibold text-navy"
          >
            Muat Ulang
          </button>
        </div>
      ) : null}

      {circle.hasOutOfScopeMembers ? (
        <div className="cuak-liquid-glass cuak-glass-tone-warn p-4 text-xs text-status-warn">
          <p className="font-bold">
            Sebagian anggota berada di luar wilayah izin operator
          </p>
          <p className="mt-1 text-ink">
            Detail anggota di luar wilayah akses disembunyikan untuk privasi. Keluarga ini tidak dapat dinyatakan aman penuh tanpa cakupan lengkap.
          </p>
        </div>
      ) : null}

      {/* Member Cards */}
      <section aria-label="Daftar anggota dalam cakupan izin" className="space-y-3">
        <h2 className="text-base font-bold text-navy">
          Anggota Terpantau ({visibleMembers.length})
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          {visibleMembers.map((member) => {
            const dist = distanceByMemberId.get(member.id);

            return (
              <article
                key={member.id}
                className={`cuak-liquid-glass ${MEMBER_CARD_TONE[member.safetyStatus]} p-4 sm:p-5`}
              >
                <div>
                  <h3 className="text-sm font-bold text-navy">
                    {member.displayName}
                  </h3>
                  {member.maskedPhone ? (
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      Kontak: {member.maskedPhone}
                    </p>
                  ) : null}
                  {member.emergencyContact ? (
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      Kontak Darurat: {member.emergencyContact}
                    </p>
                  ) : !member.maskedPhone ? (
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      Kontak: Tidak tersedia
                    </p>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <SafetyStatusBadge status={member.safetyStatus} />
                  <FreshnessBadge freshness={member.location.freshness} />
                  <GeoRiskBadge risk={member.geoRisk} />
                </div>

                <dl className="cuak-liquid-glass-sub mt-3 grid gap-1.5 p-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Lokasi Terakhir:</dt>
                    <dd className="text-right font-medium text-ink">
                      {member.location.locationLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Koordinat &amp; Akurasi:</dt>
                    <dd className="font-mono text-ink">
                      {member.location.latitude !== null &&
                      member.location.longitude !== null
                        ? `${member.location.latitude.toFixed(4)}, ${member.location.longitude.toFixed(4)} (±${member.location.accuracyMeters ?? "?"}m)`
                        : "Tidak tersedia"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Waktu GPS / Check-in:</dt>
                    <dd className="font-mono text-ink">
                      {formatTimeWib(
                        member.checkInAt ?? member.location.recordedAt
                      )}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-start justify-between gap-2 border-t border-navy/[0.08] pt-2">
                    <dt className="text-muted">Jarak ke Titik MAGMA Terdekat:</dt>
                    <dd className="text-right">
                      {!dist ||
                      !dist.hasCoordinates ||
                      dist.distanceToNearestKm === null ? (
                        <span className="font-semibold text-status-stale">
                          Tidak dapat dihitung (GPS tidak tersedia)
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <span className="font-mono font-bold text-navy">
                              {formatDistanceKm(dist.distanceToNearestKm)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted">
                            ke {dist.nearestHazardTitle?.split(" (")[0] ?? "Titik MAGMA"}
                            {dist.withinRecommendedRadius === true
                              ? " (Dalam Radius Rekomendasi)"
                              : ""}
                          </p>
                        </div>
                      )}
                    </dd>
                  </div>
                  {member.exposedHazardTitle ? (
                    <div className="flex justify-between gap-2 border-t border-navy/[0.08] pt-2">
                      <dt className="text-muted">Paparan Geohazard:</dt>
                      <dd className="text-right font-semibold text-primary-strong">
                        {member.exposedHazardTitle}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {member.checkInNote ? (
                  <p className="cuak-glass-inset mt-3 rounded-xl p-2.5 text-xs text-ink">
                    Pesan check-in: {member.checkInNote}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
