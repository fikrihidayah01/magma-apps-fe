"use client";

import Image from "next/image";

const MAGMA_VOLCANO_LEGEND = [
  { label: "G. Api Lv. I Normal", icon: "/images/markers/volcano-normal.gif", textClass: "text-status-safe" },
  { label: "Lv. II Waspada", icon: "/images/markers/volcano-waspada.gif", textClass: "text-status-warn" },
  { label: "Lv. III Siaga", icon: "/images/markers/volcano-siaga.gif", textClass: "text-primary-strong" },
  { label: "Lv. IV Awas", icon: "/images/markers/volcano-awas.gif", textClass: "text-status-sos" },
] as const;

const OTHER_HAZARD_LEGEND = [
  { label: "Episenter Gempa", icon: "/images/markers/earthquake.gif", textClass: "text-navy" },
  { label: "Potensi Tsunami", icon: "/images/markers/earthquake-tsunami.gif", textClass: "text-status-sos" },
  { label: "Tsunami", icon: "/images/markers/tsunami.gif", textClass: "text-navy" },
  { label: "Longsor / Gerakan Tanah", icon: "/images/markers/landslide.gif", textClass: "text-primary-strong" },
] as const;

const CITIZEN_LEGEND = [
  { glyph: "!", label: "SOS Aktif", text: "text-status-sos" },
  { glyph: "?", label: "Belum Konfirmasi", text: "text-status-warn" },
  { glyph: "A", label: "Aman Terkonfirmasi", text: "text-status-safe" },
] as const;

export function HazardMapLegend({
  compact = false,
  showLocalFallbackLegend = false,
  showScopedHazardLegend = false,
  hasRegionBoundaries = false,
  floating = false,
}: {
  compact?: boolean;
  showLocalFallbackLegend?: boolean;
  showScopedHazardLegend?: boolean;
  hasRegionBoundaries?: boolean;
  floating?: boolean;
}) {
  return (
    <div
      className={
        floating
          ? "cuak-liquid-glass flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-2xl px-3.5 py-2 text-xs text-ink md:pointer-events-auto md:w-fit md:max-w-full"
          : "cuak-liquid-glass-sub flex flex-wrap items-center gap-x-4 gap-y-2 rounded-none border-x-0 border-b-0 px-4 py-2.5 text-xs text-ink"
      }
    >
      {MAGMA_VOLCANO_LEGEND.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1.5 font-semibold ${item.textClass}`}
        >
          <Image
            src={item.icon}
            alt=""
            width={18}
            height={18}
            unoptimized
            aria-hidden="true"
            className="h-4.5 w-4.5 shrink-0 object-contain"
          />
          <span>{item.label}</span>
        </span>
      ))}
      {OTHER_HAZARD_LEGEND.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1.5 font-semibold ${item.textClass}`}
        >
          <Image
            src={item.icon}
            alt=""
            width={18}
            height={18}
            unoptimized
            aria-hidden="true"
            className="h-4.5 w-4.5 shrink-0 object-contain"
          />
          <span>{item.label}</span>
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5 font-semibold text-navy">
        <span className="inline-block h-3 w-3 rounded-full border-2 border-navy bg-primary-soft" />
        <span>Titik Inspeksi Peta</span>
      </span>

      {CITIZEN_LEGEND.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1.5 font-semibold ${item.text}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0">
            <circle cx="12" cy="4.6" r="2.4" fill="currentColor" />
            <path d="M9 8.4C7 8.4 5.8 9.8 5.8 11.6V14.8C5.8 15.5 6.3 16 7 16C7.7 16 8.2 15.5 8.2 14.8V11.8H8.8V20.6C8.8 21.4 9.4 22 10.2 22C11 22 11.6 21.4 11.6 20.6V15.6H12.4V20.6C12.4 21.4 13 22 13.8 22C14.6 22 15.2 21.4 15.2 20.6V11.8H15.8V14.8C15.8 15.5 16.3 16 17 16C17.7 16 18.2 15.5 18.2 14.8V11.6C18.2 9.8 17 8.4 15 8.4H9Z" fill="currentColor" />
          </svg>
          <span>{item.label} ({item.glyph})</span>
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5 font-medium text-navy">
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border-2 border-primary-strong bg-navy text-[9px] font-bold text-white">
          K
        </span>
        <span>Klaster Wilayah (Z&le;8)</span>
      </span>
      <span className="inline-flex items-center gap-1.5 font-medium text-status-stale">
        <span className="inline-block h-4 w-4 rounded-full border-2 border-dashed border-status-stale" />
        <span>GPS Basi (&gt;30m)</span>
      </span>

      {!compact ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-navy">
          <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-dashed border-navy" />
          <span>Area Seleksi Operator</span>
        </span>
      ) : null}

      {showScopedHazardLegend || showLocalFallbackLegend ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-status-warn">
          <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-status-warn bg-status-warn-soft" />
          <span>Gerakan Tanah / Hazard Backend</span>
        </span>
      ) : null}

      {hasRegionBoundaries ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-navy">
          <span className="inline-block h-3.5 w-3.5 rounded-xs border-2 border-navy bg-navy/10" />
          <span>Batas Wilayah Izin</span>
        </span>
      ) : null}
    </div>
  );
}
