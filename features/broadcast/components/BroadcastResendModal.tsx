"use client";

import { CloseXIcon, SosBeaconIcon } from "@/components/ui/Icons";
import type { BroadcastBatchRecord } from "@/types/cuak";

interface BroadcastResendModalProps {
  batch: BroadcastBatchRecord | null;
  resending: boolean;
  resendError: string | null;
  onClose: () => void;
  onConfirmResend: () => void;
}

export function BroadcastResendModal({
  batch,
  resending,
  resendError,
  onClose,
  onConfirmResend,
}: BroadcastResendModalProps) {
  if (!batch) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/45 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="resend-modal-title"
        className="cuak-glass-panel w-full max-w-md rounded-2xl p-6"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="resend-modal-title" className="text-base font-bold text-navy">
            Konfirmasi Kirim Ulang Penerima Gagal
          </h2>
          <button
            type="button"
            disabled={resending}
            aria-label="Tutup dialog"
            onClick={onClose}
            className="cuak-liquid-btn inline-flex h-10 w-10 items-center justify-center text-ink hover:text-navy disabled:opacity-50"
          >
            <CloseXIcon />
          </button>
        </div>

        <p className="cuak-glass-inset mt-3 rounded-xl p-3 text-sm text-ink">
          Hanya <strong>{batch.summary.failed}</strong> penerima berstatus{" "}
          <strong>Failed</strong> pada batch{" "}
          <span className="font-mono font-semibold">{batch.id}</span> yang akan
          dikirim ulang. Penerima yang sudah Delivered, Sent, atau Accepted
          tidak dikirim ganda.
        </p>

        {resendError ? (
          <div
            role="alert"
            className="cuak-liquid-glass-sub cuak-glass-tone-critical mt-3 flex items-start gap-2 p-3 text-xs text-status-sos"
          >
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{resendError}</span>
          </div>
        ) : null}

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            disabled={resending}
            onClick={onClose}
            className="cuak-liquid-btn min-h-11 px-4 text-sm font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={resending}
            onClick={onConfirmResend}
            className="cuak-liquid-btn-sos min-h-11 px-4 text-sm font-bold text-status-sos disabled:opacity-60"
          >
            {resending ? "Mengirim Ulang..." : "Kirim Ulang Gagal Saja"}
          </button>
        </div>
      </div>
    </div>
  );
}
