"use client";

import { FamilyCircleIcon, RefreshSpinIcon } from "@/components/ui/Icons";
import { CardTitleWithInfo } from "@/features/dashboard/CardTitleWithInfo";

interface SafetyProportionSectionProps {
  totalUniqueUsers: number;
  sosUsers: number;
  unconfirmedUsers: number;
  safeUsers: number;
  onRefresh: () => void;
  onResetFilter: () => void;
}

const CX = 140;
const CY = 128;
const ARC_RADIUS = 104;
const INNER_RING_RADIUS = 84;
const ARC_STROKE = 14;
const START_DEG = 202;
const END_DEG = -22;
const TOTAL_SWEEP_DEG = START_DEG - END_DEG;

function polarPoint(deg: number, radius: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Number((CX + radius * Math.cos(rad)).toFixed(2)),
    y: Number((CY - radius * Math.sin(rad)).toFixed(2)),
  };
}

function buildArcPath(startDeg: number, endDeg: number, radius: number): string {
  const start = polarPoint(startDeg, radius);
  const end = polarPoint(endDeg, radius);
  const largeArc = startDeg - endDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

export function SafetyProportionSection({
  totalUniqueUsers,
  sosUsers,
  unconfirmedUsers,
  safeUsers,
  onRefresh,
  onResetFilter,
}: SafetyProportionSectionProps) {
  const pct = (value: number) =>
    totalUniqueUsers === 0 ? 0 : Math.round((value / totalUniqueUsers) * 100);

  const items = [
    {
      key: "sos",
      label: "SOS Aktif",
      count: sosUsers,
      stroke: "#ff5a5f",
      dotClass: "bg-[#ff5a5f]",
    },
    {
      key: "unconfirmed",
      label: "Belum Konfirmasi",
      count: unconfirmedUsers,
      stroke: "#fbbf24",
      dotClass: "bg-[#fbbf24]",
    },
    {
      key: "safe",
      label: "Aman Terkonfirmasi",
      count: safeUsers,
      stroke: "#34d399",
      dotClass: "bg-[#34d399]",
    },
  ];

  const nonZeroSegments = items.filter((item) => item.count > 0);
  let cursorDeg = START_DEG;
  const renderedSegments = nonZeroSegments.map((item, idx) => {
    const isLast = idx === nonZeroSegments.length - 1;
    const sweepDeg =
      totalUniqueUsers > 0 ? (item.count / totalUniqueUsers) * TOTAL_SWEEP_DEG : 0;
    const nextDeg = isLast ? END_DEG : cursorDeg - sweepDeg;
    const path = buildArcPath(cursorDeg, nextDeg, ARC_RADIUS);
    cursorDeg = nextDeg;
    return { ...item, path };
  });

  const startTip = polarPoint(START_DEG, ARC_RADIUS);
  const endTip = polarPoint(END_DEG, ARC_RADIUS);
  const firstSegment = renderedSegments[0];
  const lastSegment = renderedSegments[renderedSegments.length - 1];

  return (
    <section
      aria-label="Proporsi status keselamatan"
      className="cuak-liquid-glass flex flex-col justify-between p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <CardTitleWithInfo
          title={`Bagaimana proporsi status keselamatan dari ${totalUniqueUsers} pengguna unik?`}
          description={`Ketiga kategori eksklusif berikut berjumlah tepat ${sosUsers + unconfirmedUsers + safeUsers} pengguna unik.`}
          className="flex-1"
        />
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Perbarui Hitungan"
          title="Perbarui Hitungan"
          className="cuak-liquid-btn inline-flex h-11 w-11 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy"
        >
          <RefreshSpinIcon className="h-[18px] w-[18px]" />
        </button>
      </div>

      {totalUniqueUsers === 0 ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub mt-5 flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center"
        >
          <div>
            <p className="text-sm font-semibold text-navy">
              Tidak ada pengguna unik pada cakupan filter saat ini
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Ubah pilihan kabupaten/kecamatan atau perluas filter radius untuk melihat distribusi status keselamatan.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetFilter}
            className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center px-4 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Reset Filter Wilayah
          </button>
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center pt-4">
          <div
            role="img"
            aria-label={`Diagram proporsi status keselamatan: ${sosUsers} SOS Aktif (${pct(sosUsers)}%), ${unconfirmedUsers} Belum Konfirmasi (${pct(unconfirmedUsers)}%), ${safeUsers} Aman Terkonfirmasi (${pct(safeUsers)}%)`}
            className="relative w-full max-w-[360px]"
          >
            <svg
              viewBox="0 0 280 198"
              className="h-auto w-full"
              aria-hidden="true"
            >
              <path
                d={buildArcPath(START_DEG, END_DEG, INNER_RING_RADIUS)}
                fill="none"
                stroke="var(--color-border)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />

              <path
                d={buildArcPath(START_DEG, END_DEG, ARC_RADIUS)}
                fill="none"
                stroke="#eef1f6"
                strokeWidth={ARC_STROKE}
                strokeLinecap="round"
              />

              {firstSegment ? (
                <circle
                  cx={startTip.x}
                  cy={startTip.y}
                  r={ARC_STROKE / 2}
                  fill={firstSegment.stroke}
                />
              ) : null}

              {lastSegment ? (
                <circle
                  cx={endTip.x}
                  cy={endTip.y}
                  r={ARC_STROKE / 2}
                  fill={lastSegment.stroke}
                />
              ) : null}

              {renderedSegments.map((segment) => (
                <path
                  key={segment.key}
                  d={segment.path}
                  fill="none"
                  stroke={segment.stroke}
                  strokeWidth={ARC_STROKE}
                  strokeLinecap="butt"
                >
                  <title>
                    {`${segment.label}: ${segment.count} warga (${pct(segment.count)}%)`}
                  </title>
                </path>
              ))}
            </svg>

            <div className="pointer-events-none absolute inset-x-0 top-[28%] flex flex-col items-center text-center">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/85 bg-[#f0f7ff]/85 text-[#0284c7] shadow-[0_2px_8px_rgba(17,26,74,0.08)] backdrop-blur-sm">
                <FamilyCircleIcon className="h-5 w-5" />
              </span>
              <span className="mt-2.5 text-xs font-medium text-muted sm:text-sm">
                Pengguna Unik
              </span>
              <span className="mt-0.5 font-mono text-4xl font-extrabold tabular-nums text-navy sm:text-5xl">
                {totalUniqueUsers}
              </span>
              <span className="mt-2.5 inline-flex items-center gap-1 rounded-full border border-white/85 bg-white/75 px-3.5 py-1 text-xs font-semibold shadow-[0_2px_6px_rgba(17,26,74,0.06),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md">
                <span className={sosUsers > 0 ? "text-status-sos" : "text-status-safe"}>
                  {sosUsers > 0 ? `${sosUsers} SOS aktif` : `${safeUsers} aman`}
                </span>
                <span className="text-muted">dari {totalUniqueUsers} warga</span>
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-border/60 pt-3">
            {items.map((item) => (
              <div key={item.key} className="flex items-center gap-1.5 text-xs">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dotClass}`}
                />
                <span className="text-muted">{item.label}</span>
                <span className="font-mono font-bold tabular-nums text-navy">
                  {pct(item.count)}%
                </span>
                <span className="font-mono text-[11px] text-muted">
                  ({item.count})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
