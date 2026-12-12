"use client";

interface HazardMapHeaderProps {
  compact: boolean;
  zoomLevel: number;
  floating?: boolean;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onReset: () => void;
}

export function HazardMapHeader({
  compact,
  zoomLevel,
  floating = false,
  onZoomOut,
  onZoomIn,
  onReset,
}: HazardMapHeaderProps) {
  const wrapperClass = floating
    ? "cuak-liquid-glass pointer-events-auto absolute top-3 left-3 z-[450] flex w-fit max-w-[calc(100%-6.5rem)] flex-wrap items-center gap-2.5 rounded-2xl px-3.5 py-1.5 md:max-w-[calc(100%-356px)] xl:max-w-[calc(100%-386px)] 2xl:max-w-[calc(100%-406px)]"
    : "flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-gradient-to-r from-surface via-surface to-[#f8f9fc] px-4 py-2.5";

  const insetClass = floating
    ? "cuak-glass-inset flex items-center gap-1 rounded-full p-1"
    : "cuak-inset flex items-center gap-1 p-1";

  const btnClass = floating
    ? "cuak-liquid-btn inline-flex h-9 w-9 items-center justify-center text-sm font-bold text-navy hover:text-primary-strong"
    : "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-surface text-sm font-bold text-navy shadow-xs transition hover:bg-white hover:shadow-sm";

  const resetBtnClass = floating
    ? "cuak-liquid-btn h-9 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong"
    : "min-h-11 rounded-lg bg-surface px-3 text-xs font-semibold text-navy shadow-xs transition hover:bg-white hover:shadow-sm";

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-navy">
          {compact
            ? "Peta MAGMA Indonesia, CARTO Positron & WMS VSI"
            : "Peta MAGMA Indonesia, WMS VSI & Inspeksi Titik"}
        </span>
      </div>

      <div className={insetClass}>
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Perkecil peta"
          className={btnClass}
        >
          -
        </button>
        <span className="min-w-11 text-center font-mono text-xs font-semibold text-ink">
          Z{zoomLevel}
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Perbesar peta"
          className={btnClass}
        >
          +
        </button>
        <button
          type="button"
          onClick={onReset}
          aria-label="Reset tampilan peta ke cakupan wilayah aktif"
          className={resetBtnClass}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
