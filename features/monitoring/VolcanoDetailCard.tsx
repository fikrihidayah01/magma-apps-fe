"use client";

import { MagmaLevelBadge } from "@/components/ui/StatusBadges";
import type { DatasetStatusMeta } from "@/features/monitoring/hooks/useMagmaData";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { MagmaVolcanoDetail, MagmaVolcanoItem } from "@/types/magma";

interface VolcanoDetailCardProps {
  selectedVolcano: MagmaVolcanoItem | null;
  detail: MagmaVolcanoDetail | null;
  loading: boolean;
  meta: DatasetStatusMeta | null;
  onRetry: (code: string) => void;
}

function getSafeHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function VolcanoDetailCard({
  selectedVolcano,
  detail,
  loading,
  meta,
  onRetry,
}: VolcanoDetailCardProps) {
  if (!selectedVolcano && !detail) {
    return (
      <section
        aria-label="Detail laporan gunung api MAGMA"
        className="cuak-glass-card p-4"
      >
        <h2 className="text-sm font-bold text-navy">
          Detail Aktivitas &amp; Letusan Gunung Api (VAR / VEN)
        </h2>
        <p className="mt-2 text-xs text-muted">
          Klik marker gunung api pada peta untuk memuat laporan aktivitas (VAR) dan catatan letusan terbaru (VEN) secara on-demand.
        </p>
      </section>
    );
  }

  const code = selectedVolcano?.code ?? detail?.code ?? "";
  const latestVar = detail?.latestVar ?? null;
  const latestVen = detail?.latestEruption ?? null;
  const varShareUrl = getSafeHttpsUrl(latestVar?.shareUrl);
  const venShareUrl = getSafeHttpsUrl(latestVen?.shareUrl);

  return (
    <section
      aria-label="Detail laporan gunung api MAGMA"
      className="cuak-glass-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-navy">
            {selectedVolcano
              ? `G. ${selectedVolcano.name} (${selectedVolcano.code})`
              : `Gunung Api ${code}`}
          </h2>
          {selectedVolcano ? (
            <p className="mt-0.5 text-xs text-muted">
              {selectedVolcano.regency}, {selectedVolcano.province} ({selectedVolcano.elevationMasl} mdpl)
            </p>
          ) : null}
        </div>
        {selectedVolcano ? (
          <MagmaLevelBadge level={selectedVolcano.alertLevel} />
        ) : null}
      </div>

      {meta?.sourceStatus === "stale_rate_limited" ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-warn/40 bg-status-warn-soft p-2.5 text-xs text-status-warn"
        >
          {meta.notice ??
            `Batas permintaan API MAGMA tercapai (429). Menampilkan data cache terakhir${meta.retryAfterSeconds ? ` - coba lagi dalam ${meta.retryAfterSeconds} detik` : ""}.`}
        </div>
      ) : meta?.sourceStatus === "stale_error" ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-warn/40 bg-status-warn-soft p-2.5 text-xs text-status-warn"
        >
          {meta.notice ??
            "Layanan detail MAGMA sedang gangguan. Menampilkan data cache terakhir."}
        </div>
      ) : meta?.sourceStatus === "unavailable" ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-status-sos/30 bg-status-sos-soft p-3 text-xs text-status-sos"
        >
          <p className="font-bold">Detail VAR/VEN sementara tidak tersedia</p>
          <p className="mt-0.5 text-ink">
            {meta.notice ??
              `Gagal memuat detail laporan gunung api dari layanan MAGMA.${
                meta.retryAfterSeconds
                  ? ` Coba lagi dalam ${meta.retryAfterSeconds} detik.`
                  : ""
              }`}
          </p>
          {code ? (
            <button
              type="button"
              onClick={() => onRetry(code)}
              className="mt-2 min-h-11 rounded-lg border border-status-sos/35 bg-surface px-3 text-xs font-semibold text-status-sos hover:border-navy hover:text-navy"
            >
              Muat Ulang Detail
            </button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div
          aria-busy="true"
          className="mt-3 space-y-2 rounded-lg border border-border bg-canvas p-3"
        >
          <div className="h-4 w-1/2 animate-pulse rounded bg-border" />
          <div className="h-16 animate-pulse rounded bg-border" />
          <div className="h-12 animate-pulse rounded bg-border" />
        </div>
      ) : detail ? (
        <div className="mt-3 space-y-3 text-xs">
          {meta?.fetchedAt ? (
            <p className="font-mono text-[11px] text-muted">
              Snapshot detail: {formatTimeWib(meta.fetchedAt)}
            </p>
          ) : null}

          {/* VAR Section */}
          <div className="rounded-lg border border-border bg-canvas p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-bold text-navy">
                Laporan Aktivitas Gunung Api (VAR)
              </span>
              {latestVar?.noticeNumber ? (
                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink">
                  {latestVar.noticeNumber}
                </span>
              ) : null}
            </div>

            {latestVar ? (
              <div className="mt-2 space-y-1.5 text-ink">
                <p className="font-mono text-[11px] text-muted">
                  Tanggal: {latestVar.reportDate ?? "-"}
                  {latestVar.author ? ` | Penyusun: ${latestVar.author}` : ""}
                </p>
                {latestVar.visualDescription ? (
                  <div>
                    <p className="font-semibold text-navy">Pengamatan Visual</p>
                    <p className="leading-relaxed">
                      {latestVar.visualDescription}
                    </p>
                  </div>
                ) : null}
                {latestVar.climatologyDescription ? (
                  <div>
                    <p className="font-semibold text-navy">Klimatologi</p>
                    <p className="leading-relaxed">
                      {latestVar.climatologyDescription}
                    </p>
                  </div>
                ) : null}
                {latestVar.seismicDescriptions.length > 0 ? (
                  <div>
                    <p className="font-semibold text-navy">Kegempaan</p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                      {latestVar.seismicDescriptions.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {latestVar.recommendation ? (
                  <div className="rounded border border-primary-strong/20 bg-primary-soft/60 p-2">
                    <p className="font-semibold text-primary-strong">
                      Rekomendasi Resmi
                    </p>
                    <p className="mt-0.5 leading-relaxed text-ink">
                      {latestVar.recommendation}
                    </p>
                  </div>
                ) : null}
                {varShareUrl ? (
                  <a
                    href={varShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-semibold text-primary-strong underline hover:text-navy"
                  >
                    Buka Laporan VAR Resmi di MAGMA Indonesia
                  </a>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-muted">
                Laporan VAR terbaru belum tersedia untuk gunung api ini.
              </p>
            )}
          </div>

          {/* VEN Section */}
          <div className="rounded-lg border border-border bg-canvas p-3">
            <span className="font-bold text-navy">
              Laporan Kejadian Letusan (VEN) Terbaru
            </span>
            {latestVen ? (
              <div className="mt-2 space-y-1.5 text-ink">
                <p className="font-mono text-[11px] text-muted">
                  Waktu: {latestVen.localDatetime} {latestVen.timeZone}
                  {latestVen.activityLevel
                    ? ` | ${latestVen.activityLevel}`
                    : ""}
                </p>
                {latestVen.visualDescription ? (
                  <p className="leading-relaxed">
                    {latestVen.visualDescription}
                  </p>
                ) : null}
                {latestVen.instrumentalDescription ? (
                  <p className="leading-relaxed text-muted">
                    Instrumental: {latestVen.instrumentalDescription}
                  </p>
                ) : null}
                {latestVen.recommendation ? (
                  <div className="rounded border border-border bg-surface p-2">
                    <p className="font-semibold text-navy">Rekomendasi VEN</p>
                    <p className="mt-0.5 leading-relaxed">
                      {latestVen.recommendation}
                    </p>
                  </div>
                ) : null}
                {venShareUrl ? (
                  <a
                    href={venShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-semibold text-primary-strong underline hover:text-navy"
                  >
                    Buka Laporan VEN Resmi di MAGMA Indonesia
                  </a>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-muted">
                Belum ada catatan kejadian letusan (VEN) terbaru untuk gunung api ini.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
