"use client";

import { useId } from "react";
import type { MagmaAlertLevel } from "@/types/cuak";

interface VolcanoAlertGaugeProps {
  alertLevel: MagmaAlertLevel;
  size?: "default" | "compact";
}

interface GaugeLevelMeta {
  step: 1 | 2 | 3 | 4;
  roman: "I" | "II" | "III" | "IV";
  label: string;
  accent: string;
  orbBottom: string;
  fanTop: string;
  fanBottom: string;
}

const GAUGE_META: Record<MagmaAlertLevel, GaugeLevelMeta> = {
  normal: {
    step: 1,
    roman: "I",
    label: "Normal",
    accent: "#16a34a",
    orbBottom: "#bbf7d0",
    fanTop: "rgba(22, 163, 74, 0.22)",
    fanBottom: "rgba(22, 163, 74, 0.04)",
  },
  waspada: {
    step: 2,
    roman: "II",
    label: "Waspada",
    accent: "#d97706",
    orbBottom: "#fde68a",
    fanTop: "rgba(217, 119, 6, 0.22)",
    fanBottom: "rgba(217, 119, 6, 0.04)",
  },
  siaga: {
    step: 3,
    roman: "III",
    label: "Siaga",
    accent: "#ea580c",
    orbBottom: "#fed7aa",
    fanTop: "rgba(234, 88, 12, 0.24)",
    fanBottom: "rgba(234, 88, 12, 0.04)",
  },
  awas: {
    step: 4,
    roman: "IV",
    label: "Awas",
    accent: "#dc2626",
    orbBottom: "#fecaca",
    fanTop: "rgba(220, 38, 38, 0.24)",
    fanBottom: "rgba(220, 38, 38, 0.05)",
  },
};

const TRACK_SEGMENTS: readonly { startDeg: number; endDeg: number; stroke: string }[] = [
  { startDeg: 180, endDeg: 135, stroke: "rgba(22, 163, 74, 0.25)" },
  { startDeg: 135, endDeg: 90, stroke: "rgba(234, 179, 8, 0.30)" },
  { startDeg: 90, endDeg: 45, stroke: "rgba(234, 88, 12, 0.28)" },
  { startDeg: 45, endDeg: 0, stroke: "rgba(220, 38, 38, 0.26)" },
];

const CX = 90;
const CY = 86;
const ARC_RADIUS = 72;

function polarPoint(deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Number((CX + ARC_RADIUS * Math.cos(rad)).toFixed(2)),
    y: Number((CY - ARC_RADIUS * Math.sin(rad)).toFixed(2)),
  };
}

function buildArcPath(startDeg: number, endDeg: number): string {
  const start = polarPoint(startDeg);
  const end = polarPoint(endDeg);
  return `M ${start.x} ${start.y} A ${ARC_RADIUS} ${ARC_RADIUS} 0 0 1 ${end.x} ${end.y}`;
}

function buildSectorPath(endDeg: number): string {
  const start = polarPoint(180);
  const end = polarPoint(endDeg);
  return `M ${CX} ${CY} L ${start.x} ${start.y} A ${ARC_RADIUS} ${ARC_RADIUS} 0 0 1 ${end.x} ${end.y} Z`;
}

export function VolcanoAlertGauge({
  alertLevel,
  size = "default",
}: VolcanoAlertGaugeProps) {
  const uid = useId();
  const meta = GAUGE_META[alertLevel];
  const activeEndDeg = 180 - meta.step * 45;
  const orbGradId = `${uid}-orb`;
  const fanGradId = `${uid}-fan`;
  const svgSizeClass =
    size === "compact"
      ? "h-auto w-full max-w-[88px]"
      : "h-[78px] w-[140px]";
  const labelSizeClass = size === "compact" ? "text-[11px]" : "text-sm";

  return (
    <div
      role="img"
      aria-label={`Level ${meta.roman} ${meta.label}`}
      className="flex flex-col items-center"
    >
      <svg
        viewBox="0 0 180 108"
        className={`${svgSizeClass} overflow-visible`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={orbGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={meta.accent} />
            <stop offset="72%" stopColor={meta.accent} stopOpacity="0.88" />
            <stop offset="100%" stopColor={meta.orbBottom} />
          </linearGradient>
          <linearGradient id={fanGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={meta.fanTop} />
            <stop offset="100%" stopColor={meta.fanBottom} />
          </linearGradient>
        </defs>

        <path d={buildSectorPath(activeEndDeg)} fill={`url(#${fanGradId})`} />

        {TRACK_SEGMENTS.map((seg) => (
          <path
            key={seg.startDeg}
            d={buildArcPath(seg.startDeg, seg.endDeg)}
            fill="none"
            stroke={seg.stroke}
            strokeWidth="6"
            strokeLinecap="butt"
          />
        ))}

        <path
          d={buildArcPath(180, activeEndDeg)}
          fill="none"
          stroke={meta.accent}
          strokeWidth="6.5"
          strokeLinecap="butt"
        />

        <circle
          cx={CX}
          cy={CY - 4}
          r="21"
          fill={`url(#${orbGradId})`}
          stroke="rgba(255, 255, 255, 0.72)"
          strokeWidth="1.5"
          style={{ filter: "drop-shadow(0 4px 8px rgba(17, 26, 74, 0.18))" }}
        />

        <text
          x={CX}
          y={CY - 3}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize="16"
          fontWeight="800"
          className="font-mono"
        >
          {meta.roman}
        </text>
      </svg>

      <span className={`-mt-0.5 font-bold leading-tight text-navy ${labelSizeClass}`}>
        {meta.label}
      </span>
    </div>
  );
}
