"use client";

import {
  BroadcastWaveIcon,
  HistoryClockIcon,
  RefreshSpinIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
} from "@/components/ui/Icons";
import { SmsDeliveryBadge } from "@/components/ui/StatusBadges";
import {
  isUuidString,
  mapBackendBatchStatusLabel,
} from "@/features/broadcast/broadcastBackendUtils";
import { GATEWAY_MODE_META } from "@/features/broadcast/broadcastEditorUtils";
import type { BackendBroadcastBatch } from "@/lib/api/broadcastBackendSchemas";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { BroadcastBatchRecord } from "@/types/cuak";

const GLASS_TABLE_WRAPPER =
  "cuak-liquid-glass-sub mt-4 overflow-hidden rounded-xl border border-white/85 shadow-[0_6px_18px_-6px_rgba(17,26,74,0.10),inset_0_1px_0_rgba(255,255,255,0.92)]";
const GLASS_THEAD_ROW =
  "bg-white/60 text-xs font-semibold text-navy backdrop-blur-md [&>th]:border-b [&>th]:border-r [&>th]:border-navy/[0.08] [&>th]:px-3.5 [&>th]:py-2.5 [&>th:last-child]:border-r-0";
const GLASS_TBODY =
  "bg-white/25 [&>tr>td]:border-b [&>tr>td]:border-r [&>tr>td]:border-navy/[0.07] [&>tr>td]:px-3.5 [&>tr>td]:py-2.5 [&>tr>td:last-child]:border-r-0 [&>tr:last-child>td]:border-b-0";

export function LatestBatchSummaryCard({
  batch,
  isBackendBatch,
  backendStatus,
  pollingStatus = false,
  pollError = null,
  onPollStatus,
}: {
  batch: BroadcastBatchRecord;
  isBackendBatch?: boolean;
  backendStatus?: BackendBroadcastBatch["status"];
  pollingStatus?: boolean;
  pollError?: string | null;
  onPollStatus?: () => void;
}) {
  const isLiveBackend = isBackendBatch ?? isUuidString(batch.id);
  const gatewayMeta = isLiveBackend
    ? {
        label: batch.isSimulated
          ? "Backend (Simulasi)"
          : "Backend Live (httpSMS)",
        badgeClass: "border-primary-strong/25 bg-primary-soft text-primary-strong",
      }
    : GATEWAY_MODE_META[batch.gatewayMode];

  const metrics = [
    {
      label: "Queued / Accepted",
      value: batch.summary.accepted,
      color: "text-status-warn",
      toneClass: "cuak-glass-tone-warn",
      iconWrapClass: "border-status-warn/25 bg-status-warn-soft/85 text-status-warn",
      icon: HistoryClockIcon,
    },
    {
      label: "Sent (Gateway)",
      value: batch.summary.sent,
      color: "text-primary-strong",
      toneClass: "cuak-glass-tone-high",
      iconWrapClass: "border-primary-strong/25 bg-primary-soft/85 text-primary-strong",
      icon: BroadcastWaveIcon,
    },
    {
      label: "Delivered",
      value: batch.summary.delivered,
      color: "text-status-safe",
      toneClass: "cuak-glass-tone-safe",
      iconWrapClass: "border-status-safe/25 bg-status-safe-soft/85 text-status-safe",
      icon: ShieldCheckIcon,
    },
    {
      label: "Failed",
      value: batch.summary.failed,
      color: "text-status-sos",
      toneClass: "cuak-glass-tone-critical",
      iconWrapClass: "border-status-sos/25 bg-status-sos-soft/85 text-status-sos",
      icon: SosBeaconIcon,
    },
    {
      label: "Unknown",
      value: batch.summary.unknown,
      color: "text-status-stale",
      toneClass: "cuak-glass-tone-neutral",
      iconWrapClass: "border-status-stale/25 bg-status-stale-soft/85 text-status-stale",
      icon: UnconfirmedQuestionIcon,
    },
  ];

  return (
    <section className="cuak-liquid-glass p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-navy">
              Ringkasan Batch Terakhir: {batch.id}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${gatewayMeta.badgeClass}`}
            >
              {gatewayMeta.label}
            </span>
            {backendStatus ? (
              <span className="rounded-full border border-navy/15 bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                Status: {mapBackendBatchStatusLabel(backendStatus)}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {batch.internalTitle} | {batch.regionLabel} | {formatTimeWib(batch.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLiveBackend && onPollStatus ? (
            <button
              type="button"
              disabled={pollingStatus}
              onClick={onPollStatus}
              className="cuak-liquid-btn inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
            >
              <RefreshSpinIcon
                className={`h-3.5 w-3.5 ${pollingStatus ? "animate-spin" : ""}`}
              />
              <span>{pollingStatus ? "Memeriksa..." : "Perbarui Status"}</span>
            </button>
          ) : null}
          <span className="cuak-glass-inset rounded-full px-3 py-1 font-mono text-xs font-semibold text-navy">
            {batch.targetCount} target unik
          </span>
        </div>
      </div>

      {pollError ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-critical mt-3 px-3.5 py-2.5 text-xs font-medium text-status-sos"
        >
          {pollError}
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className={`cuak-liquid-glass-sub ${metric.toneClass} relative overflow-hidden p-3.5`}
            >
              <Icon
                className={`pointer-events-none absolute -right-2 -bottom-2 h-14 w-14 -rotate-6 opacity-[0.14] ${metric.color}`}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">{metric.label}</p>
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border shadow-2xs ${metric.iconWrapClass}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p
                className={`relative z-10 mt-2 font-mono text-2xl font-bold tabular-nums ${metric.color}`}
              >
                {metric.value}
              </p>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-muted">
        Catatan audit: status Accepted atau Sent berarti diterima/diteruskan oleh gateway, bukan bukti SMS telah sampai ke perangkat penerima.
      </p>

      <div className={GLASS_TABLE_WRAPPER}>
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead>
              <tr className={GLASS_THEAD_ROW}>
                <th>Penerima</th>
                <th>Nomor</th>
                <th>Status Pengiriman</th>
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody className={GLASS_TBODY}>
              {batch.recipients.map((rec) => (
                <tr key={rec.recipientId} className="transition hover:bg-white/55">
                  <td className="font-semibold text-navy">{rec.displayName}</td>
                  <td className="font-mono text-muted">{rec.maskedPhone}</td>
                  <td>
                    <SmsDeliveryBadge state={rec.state} />
                  </td>
                  <td className="text-ink">{rec.reason ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
