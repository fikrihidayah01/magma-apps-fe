"use client";

import { RefreshSpinIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { getBackendExclusionRows } from "@/features/broadcast/broadcastBackendUtils";
import type { BackendBroadcastPreview } from "@/lib/api/broadcastBackendSchemas";
import { formatTimeWib } from "@/lib/geo/hazardMath";

interface BroadcastTargetPreviewSectionProps {
  includeStaleGps: boolean;
  onToggleIncludeStaleGps: (checked: boolean) => void;
  bePreview?: BackendBroadcastPreview | null;
  bePreviewExpired?: boolean;
  previewLoading?: boolean;
  previewError?: string | null;
  onRequestBackendPreview?: () => void;
}

export function BroadcastTargetPreviewSection({
  includeStaleGps,
  onToggleIncludeStaleGps,
  bePreview = null,
  bePreviewExpired = false,
  previewLoading = false,
  previewError = null,
  onRequestBackendPreview,
}: BroadcastTargetPreviewSectionProps) {
  const exclusionRows = bePreview
    ? getBackendExclusionRows(bePreview.exclusions)
    : [];
  const staleExcludedCount = bePreview?.exclusions.stale_gps ?? 0;

  return (
    <section className="cuak-liquid-glass space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-navy">
          1. Preview Target GPS (Backend)
        </h2>
        {onRequestBackendPreview ? (
          <button
            type="button"
            disabled={previewLoading}
            onClick={onRequestBackendPreview}
            className="cuak-liquid-btn inline-flex min-h-11 items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
          >
            <RefreshSpinIcon
              className={`h-3.5 w-3.5 ${previewLoading ? "animate-spin" : ""}`}
            />
            <span>
              {previewLoading ? "Menghitung..." : "Perbarui Preview Backend"}
            </span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="cuak-liquid-glass-sub p-3">
          <p className="text-xs text-muted">Kandidat Wilayah</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy">
            {bePreview ? bePreview.candidates : "-"}
          </p>
        </div>
        <div className="cuak-liquid-glass-sub cuak-glass-tone-high p-3">
          <p className="text-xs font-semibold text-primary-strong">
            Nomor Unik Eligible
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-primary-strong">
            {bePreview ? bePreview.unique_numbers : "-"}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <label
          htmlFor="broadcast-include-stale-gps"
          className="cuak-liquid-glass-sub flex min-h-11 cursor-pointer items-start gap-2.5 p-3 text-xs text-ink"
        >
          <input
            id="broadcast-include-stale-gps"
            type="checkbox"
            checked={includeStaleGps}
            onChange={(e) => onToggleIncludeStaleGps(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary-strong"
          />
          <span>
            <strong>Sertakan kelompok GPS basi (&gt;30 menit)</strong> bila didukung kebijakan server.
          </span>
        </label>

        <p className="cuak-glass-inset rounded-xl p-3 text-xs text-muted">
          Default target adalah GPS terkini (&lt;= 30 menit). Server backend saat ini mengecualikan kelompok GPS basi secara otomatis (
          {bePreview
            ? `${staleExcludedCount} warga tercatat pada exclusions.stale_gps`
            : "tercatat pada exclusions.stale_gps"}
          ).
        </p>

        {includeStaleGps ? (
          <div
            role="status"
            className="cuak-liquid-glass-sub cuak-glass-tone-warn flex items-start gap-2 p-3 text-xs text-ink"
          >
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
            <span>
              Preferensi lokal GPS basi aktif, namun server Go backend saat ini tetap mengecualikan kelompok GPS basi (&gt;30 menit) karena endpoint preview belum mendukung parameter include_stale_gps.
            </span>
          </div>
        ) : null}
      </div>

      {previewError ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-critical flex items-start gap-2 p-3 text-xs text-status-sos"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{previewError}</span>
        </div>
      ) : null}

      {bePreview ? (
        <>
          <dl className="cuak-glass-inset space-y-2 rounded-xl p-3 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">GPS Segar (&lt;= 30m):</dt>
              <dd className="font-mono font-semibold text-status-safe">
                {bePreview.fresh_users} pengguna
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Pengguna Eligible:</dt>
              <dd className="font-mono font-semibold text-navy">
                {bePreview.eligible_users} pengguna
              </dd>
            </div>
            {exclusionRows.map((row) => (
              <div key={row.key} className="flex justify-between gap-2">
                <dt className="text-muted">{row.label}</dt>
                <dd className="font-mono font-semibold text-ink">{row.count}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-2 border-t border-navy/[0.08] pt-2">
              <dt className="text-muted">Encoding / Segmen:</dt>
              <dd className="font-mono font-semibold text-navy">
                {bePreview.encoding} ({bePreview.segments_per_sms} segmen)
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Preview Berlaku Hingga:</dt>
              <dd
                className={`font-mono font-semibold ${
                  bePreviewExpired ? "text-status-sos" : "text-primary-strong"
                }`}
              >
                {formatTimeWib(bePreview.expires_at)}
                {bePreviewExpired ? " (Kedaluwarsa)" : ""}
              </dd>
            </div>
          </dl>

          <div>
            <p className="text-xs font-semibold text-navy">
              Nomor Penerima Tersamarkan ({bePreview.masked_numbers.length})
            </p>
            {bePreview.masked_numbers.length === 0 ? (
              <p className="cuak-glass-inset mt-2 rounded-xl p-3 text-xs text-muted">
                Tidak ada nomor eligible pada cakupan filter ini. Periksa rincian pengecualian di atas.
              </p>
            ) : (
              <ul className="cuak-scroll mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {bePreview.masked_numbers.map((masked, idx) => (
                  <li
                    key={`${masked}-${idx}`}
                    className="cuak-liquid-glass-sub flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-semibold text-navy">
                      {masked}
                    </span>
                    <span className="rounded-full border border-status-safe/30 bg-status-safe-soft px-2 py-0.5 text-[11px] font-semibold text-status-safe">
                      Eligible
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <p className="cuak-glass-inset rounded-xl p-3 text-xs text-muted">
          Tekan &quot;Perbarui Preview Backend&quot; atau &quot;Review &amp; Konfirmasi Kirim&quot; untuk menghitung kandidat, pengecualian GPS/izin SMS, dan daftar nomor tersamarkan dari server.
        </p>
      )}
    </section>
  );
}
