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
  BROADCAST_CATEGORY_LABELS,
  GATEWAY_MODE_META,
} from "@/features/broadcast/broadcastEditorUtils";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { BroadcastBatchRecord } from "@/types/cuak";

const GLASS_TABLE_WRAPPER =
  "cuak-liquid-glass-sub mt-4 overflow-hidden rounded-xl border border-white/85 shadow-[0_6px_18px_-6px_rgba(17,26,74,0.10),inset_0_1px_0_rgba(255,255,255,0.92)]";
const GLASS_THEAD_ROW =
  "bg-white/60 text-xs font-semibold text-navy backdrop-blur-md [&>th]:border-b [&>th]:border-r [&>th]:border-navy/[0.08] [&>th]:px-3.5 [&>th]:py-2.5 [&>th:last-child]:border-r-0";
const GLASS_TBODY =
  "bg-white/25 [&>tr>td]:border-b [&>tr>td]:border-r [&>tr>td]:border-navy/[0.07] [&>tr>td]:px-3.5 [&>tr>td]:py-2.5 [&>tr>td:last-child]:border-r-0 [&>tr:last-child>td]:border-b-0";

interface BroadcastBatchCardProps {
  batch: BroadcastBatchRecord;
  expanded: boolean;
  polling: boolean;
  pollError?: string | null;
  onToggleExpand: () => void;
  onPollStatus: (batchId: string) => void;
  onOpenResendModal: (batch: BroadcastBatchRecord) => void;
}

export function BroadcastBatchCard({
  batch,
  expanded,
  polling,
  pollError,
  onToggleExpand,
  onPollStatus,
  onOpenResendModal,
}: BroadcastBatchCardProps) {
  const gatewayMeta = GATEWAY_MODE_META[batch.gatewayMode];
  const isLiveGateway = batch.gatewayMode === "httpsms_live";

  return (
    <article className="cuak-liquid-glass p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-primary-strong">
              {batch.id}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${gatewayMeta.badgeClass}`}
            >
              {gatewayMeta.label}
            </span>
            <span className="rounded-full border border-white/75 bg-white/55 px-2.5 py-0.5 text-[11px] font-medium text-ink">
              {BROADCAST_CATEGORY_LABELS[batch.category]}
            </span>
            {batch.isAiDraft ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-navy/20 bg-white/60 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                <ShieldCheckIcon className="h-3 w-3 shrink-0 text-primary-strong" />
                <span>Draft AI</span>
              </span>
            ) : null}
            <span className="font-mono text-xs text-muted">
              {formatTimeWib(batch.createdAt)}
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-bold text-navy">
            {batch.internalTitle}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Wilayah: {batch.regionLabel} | Operator: {batch.operatorName}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isLiveGateway ? (
            <button
              type="button"
              disabled={polling}
              onClick={() => onPollStatus(batch.id)}
              className="cuak-liquid-btn inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
            >
              <RefreshSpinIcon
                className={`h-3.5 w-3.5 ${polling ? "animate-spin" : ""}`}
              />
              <span>
                {polling ? "Memeriksa..." : "Perbarui Status Gateway"}
              </span>
            </button>
          ) : null}

          {batch.summary.failed > 0 ? (
            <button
              type="button"
              onClick={() => onOpenResendModal(batch)}
              className="cuak-liquid-btn-sos min-h-11 px-3.5 text-xs font-semibold text-status-sos"
            >
              Kirim Ulang yang Gagal ({batch.summary.failed})
            </button>
          ) : null}

          <button
            type="button"
            onClick={onToggleExpand}
            className="cuak-liquid-btn min-h-11 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            {expanded ? "Sembunyikan Detail" : "Lihat Penerima"}
          </button>
        </div>
      </div>

      {pollError ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-warn mt-3 flex items-start gap-2 p-3 text-xs text-status-warn"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Pembaruan status gateway gagal (status terakhir dipertahankan):{" "}
            {pollError}
          </span>
        </div>
      ) : null}

      <p className="cuak-glass-inset mt-3 rounded-xl p-3 text-xs text-ink">
        {batch.messageBody}
      </p>

      <div className="mt-3 flex flex-wrap gap-3 font-mono text-xs">
        <span className="text-navy">Target: {batch.targetCount}</span>
        <span className="text-status-warn">
          Accepted: {batch.summary.accepted}
        </span>
        <span className="text-primary-strong">Sent: {batch.summary.sent}</span>
        <span className="text-status-safe">
          Delivered: {batch.summary.delivered}
        </span>
        <span className="text-status-sos">Failed: {batch.summary.failed}</span>
        <span className="text-status-stale">
          Unknown: {batch.summary.unknown}
        </span>
      </div>

      {expanded ? (
        <div className={GLASS_TABLE_WRAPPER}>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-xs">
              <thead>
                <tr className={GLASS_THEAD_ROW}>
                  <th>Penerima</th>
                  <th>Nomor</th>
                  <th>Status</th>
                  <th>Gateway ID</th>
                  <th>Dicek Pada</th>
                  <th>Catatan Gateway</th>
                </tr>
              </thead>
              <tbody className={GLASS_TBODY}>
                {batch.recipients.map((rec) => (
                  <tr key={rec.recipientId} className="transition hover:bg-white/55">
                    <td className="font-semibold text-navy">
                      {rec.displayName}
                    </td>
                    <td className="font-mono text-muted">
                      {rec.maskedPhone}
                    </td>
                    <td>
                      <SmsDeliveryBadge state={rec.state} />
                    </td>
                    <td className="font-mono text-ink">
                      {rec.gatewayMessageId ?? "-"}
                    </td>
                    <td className="font-mono text-muted">
                      {rec.statusCheckedAt
                        ? formatTimeWib(rec.statusCheckedAt)
                        : "-"}
                    </td>
                    <td className="text-ink">{rec.reason ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function LatestBatchSummaryCard({ batch }: { batch: BroadcastBatchRecord }) {
  const gatewayMeta = GATEWAY_MODE_META[batch.gatewayMode];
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
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {batch.internalTitle} | {batch.regionLabel} | {formatTimeWib(batch.createdAt)}
          </p>
        </div>
        <span className="cuak-glass-inset rounded-full px-3 py-1 font-mono text-xs font-semibold text-navy">
          {batch.targetCount} target unik
        </span>
      </div>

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
              <p className={`relative z-10 mt-2 font-mono text-2xl font-bold tabular-nums ${metric.color}`}>
                {metric.value}
              </p>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-muted">
        Catatan audit: status Accepted atau Sent berarti diterima/diteruskan oleh gateway httpSMS, bukan bukti SMS telah sampai ke perangkat penerima.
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
