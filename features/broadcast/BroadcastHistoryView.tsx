"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AmbientGlassBackdrop } from "@/components/ui/AmbientGlassBackdrop";
import { ArrowUpRightIcon, CloseXIcon, RefreshSpinIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { Select } from "@/components/ui/Select";
import { EmptyPanel } from "@/components/ui/StateViews";
import {
  getFailedRecipientIds,
  reconcileBroadcastBatches,
} from "@/features/broadcast/broadcastEditorUtils";
import { BroadcastBatchCard } from "@/features/broadcast/components/BroadcastBatchCard";
import {
  listBroadcastBatches,
  pollBatchStatus,
  resendFailedRecipients,
  toBroadcastServiceError,
} from "@/features/broadcast/services/broadcastAiService";
import { useConsole } from "@/features/console/ConsoleContext";
import type { BroadcastBatchRecord } from "@/types/cuak";

const PAGE_SIZE = 4;

export function BroadcastHistoryView({ embedded = false }: { embedded?: boolean }) {
  const { broadcastBatches, addBroadcastBatch, updateBroadcastBatch } =
    useConsole();
  const [statusFilter, setStatusFilter] = useState<"all" | "has_failed" | "clean">(
    "all"
  );
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(
    broadcastBatches[0]?.id ?? null
  );
  const [resendTargetBatch, setResendTargetBatch] =
    useState<BroadcastBatchRecord | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [syncingList, setSyncingList] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pollingBatchIds, setPollingBatchIds] = useState<Record<string, boolean>>(
    {}
  );
  const [pollErrors, setPollErrors] = useState<Record<string, string | null>>({});
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  const batchesRef = useRef(broadcastBatches);
  useEffect(() => {
    batchesRef.current = broadcastBatches;
  }, [broadcastBatches]);

  const applyServerBatches = useCallback(
    (serverBatches: BroadcastBatchRecord[]) => {
      const { toUpdate, toAdd } = reconcileBroadcastBatches(
        batchesRef.current,
        serverBatches
      );
      for (const batch of toUpdate) {
        updateBroadcastBatch(batch);
      }
      for (const batch of [...toAdd].reverse()) {
        addBroadcastBatch(batch);
      }
    },
    [addBroadcastBatch, updateBroadcastBatch]
  );

  const syncFromServer = useCallback(async () => {
    setSyncingList(true);
    setSyncError(null);

    try {
      const serverBatches = await listBroadcastBatches();
      applyServerBatches(serverBatches);
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(
        error,
        "Gagal menyinkronkan riwayat broadcast dari server."
      );
      setSyncError(normalized.message);
    } finally {
      setSyncingList(false);
    }
  }, [applyServerBatches]);

  useEffect(() => {
    let cancelled = false;

    async function loadOnMount() {
      setSyncingList(true);
      setSyncError(null);
      try {
        const serverBatches = await listBroadcastBatches();
        if (cancelled) return;
        applyServerBatches(serverBatches);
      } catch (error: unknown) {
        if (cancelled) return;
        const normalized = toBroadcastServiceError(
          error,
          "Gagal menyinkronkan riwayat broadcast dari server."
        );
        setSyncError(normalized.message);
      } finally {
        if (!cancelled) {
          setSyncingList(false);
        }
      }
    }

    void loadOnMount();
    return () => {
      cancelled = true;
    };
  }, [applyServerBatches]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !resending) {
        setResendTargetBatch(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [resending]);

  const filteredBatches = useMemo(() => {
    return broadcastBatches.filter((batch) => {
      if (statusFilter === "has_failed") return batch.summary.failed > 0;
      if (statusFilter === "clean") return batch.summary.failed === 0;
      return true;
    });
  }, [broadcastBatches, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filteredBatches.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  async function handlePollStatus(batchId: string) {
    if (pollingBatchIds[batchId]) return;
    setPollingBatchIds((prev) => ({ ...prev, [batchId]: true }));
    setPollErrors((prev) => ({ ...prev, [batchId]: null }));

    try {
      const response = await pollBatchStatus(batchId);
      updateBroadcastBatch(response.batch);
      if (response.pollError) {
        setPollErrors((prev) => ({ ...prev, [batchId]: response.pollError ?? null }));
      }
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(
        error,
        "Gagal memeriksa status gateway httpSMS."
      );
      setPollErrors((prev) => ({ ...prev, [batchId]: normalized.message }));
    } finally {
      setPollingBatchIds((prev) => ({ ...prev, [batchId]: false }));
    }
  }

  async function handleConfirmResendFailed() {
    if (!resendTargetBatch || resending) return;
    const failedIds = getFailedRecipientIds(resendTargetBatch);
    if (failedIds.length === 0) {
      setResendError("Tidak ada penerima berstatus gagal definitif pada batch ini.");
      return;
    }

    setResending(true);
    setResendError(null);

    try {
      const updatedBatch = await resendFailedRecipients(
        resendTargetBatch.id,
        failedIds
      );
      updateBroadcastBatch(updatedBatch);
      setResendTargetBatch(null);
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(
        error,
        "Gagal mengirim ulang penerima yang gagal."
      );
      setResendError(normalized.message);
    } finally {
      setResending(false);
    }
  }

  const filterSelectId = embedded
    ? "embedded-history-status-filter"
    : "history-status-filter";
  const HeadingTag = embedded ? "h2" : "h1";

  return (
    <div className="relative space-y-6">
      {!embedded ? <AmbientGlassBackdrop /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <HeadingTag className={embedded ? "text-xl font-bold text-navy" : "text-2xl font-bold text-navy"}>
            Riwayat &amp; Status Pengiriman Broadcast
          </HeadingTag>
          <p className="mt-1 text-sm text-muted">
            Log audit setiap batch SMS dan status gateway httpSMS. Pengiriman ulang hanya diizinkan untuk penerima berstatus gagal definitif setelah konfirmasi operator.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncingList}
            onClick={syncFromServer}
            className="cuak-liquid-btn inline-flex min-h-11 items-center gap-2 px-4 py-2 text-sm font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
          >
            <RefreshSpinIcon className={`h-4 w-4 ${syncingList ? "animate-spin" : ""}`} />
            <span>{syncingList ? "Menyinkronkan..." : "Sinkronkan Log"}</span>
          </button>

          {!embedded ? (
            <Link
              href="/broadcast"
              className="cuak-liquid-btn-primary inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white"
            >
              <span>Buat Broadcast Baru</span>
              <ArrowUpRightIcon className="h-4 w-4 shrink-0" />
            </Link>
          ) : null}
        </div>
      </div>

      {syncError ? (
        <div
          role="alert"
          className="cuak-liquid-glass cuak-glass-tone-warn flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs text-ink"
        >
          <div className="flex items-start gap-2">
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
            <span>{syncError} Data riwayat lokal yang sudah dimuat tetap ditampilkan.</span>
          </div>
          <button
            type="button"
            onClick={syncFromServer}
            className="cuak-liquid-btn min-h-10 px-3.5 text-xs font-semibold text-status-warn hover:text-navy"
          >
            Coba Sinkronkan Lagi
          </button>
        </div>
      ) : null}

      <section className="cuak-liquid-glass relative z-20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor={filterSelectId} className="text-xs font-semibold text-navy">
            Filter Hasil Batch
          </label>
          <Select<"all" | "has_failed" | "clean">
            id={filterSelectId}
            value={statusFilter}
            options={[
              { value: "all", label: `Semua Batch (${broadcastBatches.length})` },
              { value: "has_failed", label: "Memiliki Penerima Gagal" },
              { value: "clean", label: "Tanpa Kegagalan" },
            ]}
            onChange={(value) => {
              setStatusFilter(value);
              setCurrentPage(1);
            }}
            variant="glass"
            className="w-full sm:w-64"
          />
        </div>
      </section>

      {paginated.length === 0 ? (
        <EmptyPanel
          variant="glass"
          title="Belum ada riwayat batch pada filter ini"
          description="Ubah filter hasil batch atau kirim broadcast baru."
          actionLabel="Tampilkan Semua Batch"
          onAction={() => setStatusFilter("all")}
        />
      ) : (
        <div className="space-y-4">
          {paginated.map((batch) => (
            <BroadcastBatchCard
              key={batch.id}
              batch={batch}
              expanded={expandedBatchId === batch.id}
              polling={Boolean(pollingBatchIds[batch.id])}
              pollError={pollErrors[batch.id]}
              onToggleExpand={() =>
                setExpandedBatchId((prev) => (prev === batch.id ? null : batch.id))
              }
              onPollStatus={handlePollStatus}
              onOpenResendModal={(target) => {
                setResendError(null);
                setResendTargetBatch(target);
              }}
            />
          ))}

          <div className="cuak-liquid-glass flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-muted">
            <span>
              Halaman {safePage} dari {totalPages} ({filteredBatches.length} batch)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="cuak-liquid-btn min-h-10 px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="cuak-liquid-btn min-h-10 px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {resendTargetBatch ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/45 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resend-modal-title"
            className="cuak-glass-panel w-full max-w-md rounded-2xl p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <h2
                id="resend-modal-title"
                className="text-base font-bold text-navy"
              >
                Konfirmasi Kirim Ulang Penerima Gagal
              </h2>
              <button
                type="button"
                disabled={resending}
                aria-label="Tutup dialog"
                onClick={() => setResendTargetBatch(null)}
                className="cuak-liquid-btn inline-flex h-10 w-10 items-center justify-center text-ink hover:text-navy disabled:opacity-50"
              >
                <CloseXIcon />
              </button>
            </div>

            <p className="cuak-glass-inset mt-3 rounded-xl p-3 text-sm text-ink">
              Hanya <strong>{resendTargetBatch.summary.failed}</strong> penerima berstatus{" "}
              <strong>Failed</strong> pada batch{" "}
              <span className="font-mono font-semibold">
                {resendTargetBatch.id}
              </span>{" "}
              yang akan dikirim ulang. Penerima yang sudah Delivered, Sent, atau Accepted tidak dikirim ganda.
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
                onClick={() => setResendTargetBatch(null)}
                className="cuak-liquid-btn min-h-11 px-4 text-sm font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resending}
                onClick={handleConfirmResendFailed}
                className="cuak-liquid-btn-sos min-h-11 px-4 text-sm font-bold text-status-sos disabled:opacity-60"
              >
                {resending ? "Mengirim Ulang..." : "Kirim Ulang Gagal Saja"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
