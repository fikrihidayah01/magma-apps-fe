"use client";

import { useEffect } from "react";
import { CloseXIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { buildBroadcastPreviewMessage } from "@/features/broadcast/broadcastEditorUtils";
import type { BackendBroadcastPreview } from "@/lib/api/broadcastBackendSchemas";
import { formatTimeWib } from "@/lib/geo/hazardMath";

interface BroadcastConfirmModalProps {
  open: boolean;
  activeRegionLabel: string;
  segments: number;
  messageBody: string;
  isAiDraft: boolean;
  aiDraftConfirmed: boolean;
  includeStaleGps?: boolean;
  submitting: boolean;
  submitError: string | null;
  bePreview?: BackendBroadcastPreview | null;
  bePreviewExpired?: boolean;
  onChangeAiDraftConfirmed: (checked: boolean) => void;
  onClose: () => void;
  onConfirmSend: () => void;
}

export function BroadcastConfirmModal({
  open,
  activeRegionLabel,
  segments,
  messageBody,
  isAiDraft,
  aiDraftConfirmed,
  includeStaleGps = false,
  submitting,
  submitError,
  bePreview = null,
  bePreviewExpired = false,
  onChangeAiDraftConfirmed,
  onClose,
  onConfirmSend,
}: BroadcastConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const trimmed = messageBody.trim();
  const displayTargetCount = bePreview ? bePreview.unique_numbers : 0;
  const previewText = bePreview
    ? bePreview.message
    : buildBroadcastPreviewMessage(trimmed);
  const displaySegments = bePreview ? bePreview.segments_per_sms : segments;
  const confirmDisabled =
    submitting ||
    (isAiDraft && !aiDraftConfirmed) ||
    bePreviewExpired ||
    !bePreview ||
    bePreview.unique_numbers === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/45 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-broadcast-title"
        className="cuak-glass-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-broadcast-title" className="text-lg font-bold text-navy">
            Konfirmasi Pengiriman Batch SMS
          </h2>
          <button
            type="button"
            disabled={submitting}
            aria-label="Tutup dialog konfirmasi"
            onClick={onClose}
            className="cuak-liquid-btn inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink hover:text-navy disabled:opacity-50"
          >
            <CloseXIcon />
          </button>
        </div>

        <dl className="cuak-liquid-glass-sub mt-4 space-y-2 p-4 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Cakupan Wilayah:</dt>
            <dd className="text-right font-semibold text-navy">
              {activeRegionLabel}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Total Penerima Valid Unik:</dt>
            <dd className="font-mono font-bold text-primary-strong">
              {displayTargetCount} nomor (1 SMS/nomor)
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Estimasi Segmen:</dt>
            <dd className="font-mono text-ink">
              {displaySegments} segmen (
              {bePreview
                ? `${bePreview.encoding}, ${bePreview.message.length} karakter`
                : `${trimmed.length} karakter`}
              )
            </dd>
          </div>
          {bePreview ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Preview Berlaku Hingga:</dt>
              <dd className="font-mono font-semibold text-navy">
                {formatTimeWib(bePreview.expires_at)}
              </dd>
            </div>
          ) : null}
          {includeStaleGps ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Preferensi GPS Basi:</dt>
              <dd className="text-right font-semibold text-status-warn">
                Dikecualikan server (&lt;= 30m)
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Asal Draft:</dt>
            <dd className="font-semibold text-navy">
              {isAiDraft ? "Draft AI (Wajib Pengesahan)" : "Manual Operator"}
            </dd>
          </div>
        </dl>

        <div className="cuak-glass-inset mt-4 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-muted">
            Pratinjau Isi SMS Final:
          </p>
          <p className="mt-1 text-sm text-navy">{previewText}</p>
        </div>

        {isAiDraft ? (
          <label className="cuak-liquid-glass-sub cuak-glass-tone-high mt-4 flex min-h-11 cursor-pointer items-start gap-2.5 p-3 text-xs text-navy">
            <input
              type="checkbox"
              checked={aiDraftConfirmed}
              onChange={(event) => onChangeAiDraftConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary-strong"
            />
            <span>
              Saya telah memeriksa isi draft AI, sumber informasi, dan mengesahkan instruksi sebelum pengiriman.
            </span>
          </label>
        ) : null}

        {bePreviewExpired ? (
          <div
            role="alert"
            className="cuak-liquid-glass-sub cuak-glass-tone-warn mt-3 flex items-start gap-2 p-3 text-xs font-semibold text-status-warn"
          >
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Preview target sudah kedaluwarsa (batas 5 menit). Tutup modal ini dan buat preview baru sebelum mengirim.
            </span>
          </div>
        ) : null}

        {submitError ? (
          <div
            role="alert"
            className="cuak-liquid-glass-sub cuak-glass-tone-critical mt-3 flex items-start gap-2 p-3 text-xs font-semibold text-status-sos"
          >
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="cuak-liquid-btn min-h-11 px-4 py-2 text-sm font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
          >
            Batal (Esc)
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirmSend}
            className="cuak-liquid-btn-sos min-h-11 px-5 py-2 text-sm font-bold text-status-sos disabled:opacity-60"
          >
            {submitting
              ? "Mengirim Batch SMS..."
              : "Konfirmasi & Kirim Batch"}
          </button>
        </div>
      </div>
    </div>
  );
}
