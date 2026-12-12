"use client";

export function MapLegendOverlay({
  unlocatedCount = 0,
}: {
  unlocatedCount?: number;
}) {
  return (
    <div className="pointer-events-auto max-w-full rounded-lg border border-border bg-surface/95 px-3.5 py-2.5 text-xs text-ink shadow-sm backdrop-blur-xs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-status-sos">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-status-sos text-[10px] font-bold text-white">
            !
          </span>
          <span>SOS Aktif</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-status-warn">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-status-warn text-[10px] font-bold text-white">
            ?
          </span>
          <span>Belum Konfirmasi</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-status-safe">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-status-safe text-[10px] font-bold text-white">
            A
          </span>
          <span>Aman Terkonfirmasi</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-status-stale">
          <span className="inline-block h-4 w-4 rounded-full border-2 border-dashed border-status-stale" />
          <span>Garis Putus: GPS Basi (&gt;30m)</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-primary-strong">
          <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-primary-strong bg-primary-soft" />
          <span>Zona Rekomendasi MAGMA (Simulasi)</span>
        </span>
      </div>
      {unlocatedCount > 0 ? (
        <p className="mt-1.5 text-[11px] text-muted">
          {unlocatedCount} warga dalam filter tidak memiliki GPS terakhir sehingga tidak muncul di peta.
        </p>
      ) : null}
    </div>
  );
}
