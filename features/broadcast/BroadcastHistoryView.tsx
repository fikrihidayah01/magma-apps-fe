"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AmbientGlassBackdrop } from "@/components/ui/AmbientGlassBackdrop";
import { ArrowUpRightIcon, RefreshSpinIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "@/components/ui/StateViews";
import { isUuidString } from "@/features/broadcast/broadcastBackendUtils";
import { reconcileBroadcastBatches } from "@/features/broadcast/broadcastEditorUtils";
import {
  filterBroadcastBatches,
  hydrateAndRecoverStoredBatches,
  loadStoredBatchRefs,
  mergeBatchRecoveryMeta,
  saveStoredBatchRef,
  toStoredBatchRef,
  type BroadcastHistoryStatusFilter,
} from "@/features/broadcast/broadcastHistoryUtils";
import { BroadcastBatchCard } from "@/features/broadcast/components/BroadcastBatchCard";
import { BroadcastHistoryToolbar } from "@/features/broadcast/components/BroadcastHistoryToolbar";
import {
  listBroadcastBatchesWithMeta,
  pollBatchStatus,
  toBroadcastServiceError,
} from "@/features/broadcast/services/broadcastAiService";
import { useConsole } from "@/features/console/ConsoleContext";
import type { BackendBroadcastBatch } from "@/lib/api/broadcastBackendSchemas";
import type { BroadcastBatchRecord } from "@/types/cuak";

const PAGE_SIZE = 4;

export function BroadcastHistoryView({ embedded = false }: { embedded?: boolean }) {
  const { operator, broadcastBatches, addBroadcastBatch, updateBroadcastBatch } =
    useConsole();
  const [backendStatusById, setBackendStatusById] = useState<
    Record<string, BackendBroadcastBatch["status"]>
  >({});
  const [statusFilter, setStatusFilter] =
    useState<BroadcastHistoryStatusFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [lookupBatchId, setLookupBatchId] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(
    broadcastBatches[0]?.id ?? null
  );
  const [currentPage, setCurrentPage] = useState(1);

  const [syncingList, setSyncingList] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pollingBatchIds, setPollingBatchIds] = useState<Record<string, boolean>>({});
  const [pollErrors, setPollErrors] = useState<Record<string, string | null>>({});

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
      for (const batch of toUpdate) updateBroadcastBatch(batch);
      for (const batch of [...toAdd].reverse()) addBroadcastBatch(batch);
    },
    [addBroadcastBatch, updateBroadcastBatch]
  );

  const runRecoverySync = useCallback(
    () =>
      hydrateAndRecoverStoredBatches({
        operatorId: operator.id,
        listBatches: listBroadcastBatchesWithMeta,
        pollBatch: pollBatchStatus,
        getErrorStatus: (err) => toBroadcastServiceError(err, "").status,
      }),
    [operator.id]
  );

  const syncFromServer = useCallback(async () => {
    setSyncingList(true);
    setSyncError(null);
    try {
      const { batches, nextStatuses } = await runRecoverySync();
      applyServerBatches(batches);
      if (Object.keys(nextStatuses).length > 0) {
        setBackendStatusById((prev) => ({ ...prev, ...nextStatuses }));
      }
    } catch (error: unknown) {
      setSyncError(
        toBroadcastServiceError(error, "Gagal menyinkronkan riwayat broadcast dari server.")
          .message
      );
    } finally {
      setSyncingList(false);
    }
  }, [applyServerBatches, runRecoverySync]);

  useEffect(() => {
    let cancelled = false;
    async function loadOnMount() {
      setSyncingList(true);
      setSyncError(null);
      try {
        const { batches, nextStatuses } = await runRecoverySync();
        if (cancelled) return;
        applyServerBatches(batches);
        if (Object.keys(nextStatuses).length > 0) {
          setBackendStatusById((prev) => ({ ...prev, ...nextStatuses }));
        }
      } catch (error: unknown) {
        if (cancelled) return;
        setSyncError(
          toBroadcastServiceError(error, "Gagal menyinkronkan riwayat broadcast dari server.")
            .message
        );
      } finally {
        if (!cancelled) setSyncingList(false);
      }
    }
    void loadOnMount();
    return () => {
      cancelled = true;
    };
  }, [applyServerBatches, runRecoverySync]);

  const visibleBatches = useMemo(
    () => broadcastBatches.filter((batch) => isUuidString(batch.id)),
    [broadcastBatches]
  );
  const filteredBatches = useMemo(
    () => filterBroadcastBatches(visibleBatches, { statusFilter, dateFrom, dateTo }),
    [visibleBatches, statusFilter, dateFrom, dateTo]
  );

  const hasActiveFilter = statusFilter !== "all" || dateFrom !== "" || dateTo !== "";
  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filteredBatches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  async function handlePollStatus(batchId: string) {
    if (pollingBatchIds[batchId]) return;
    setPollingBatchIds((prev) => ({ ...prev, [batchId]: true }));
    setPollErrors((prev) => ({ ...prev, [batchId]: null }));
    try {
      const response = await pollBatchStatus(batchId);
      const ref = loadStoredBatchRefs(operator.id).find((r) => r.id === batchId);
      const merged = mergeBatchRecoveryMeta(response.batch, ref);
      saveStoredBatchRef(operator.id, toStoredBatchRef(merged));
      updateBroadcastBatch(merged);
      if (response.backendBatch) {
        const nextStatus = response.backendBatch.status;
        setBackendStatusById((prev) => ({ ...prev, [batchId]: nextStatus }));
      }
      if (response.pollError) {
        setPollErrors((prev) => ({ ...prev, [batchId]: response.pollError ?? null }));
      }
    } catch (error: unknown) {
      setPollErrors((prev) => ({
        ...prev,
        [batchId]: toBroadcastServiceError(error, "Gagal memeriksa status terbaru dari gateway.").message,
      }));
    } finally {
      setPollingBatchIds((prev) => ({ ...prev, [batchId]: false }));
    }
  }

  async function handleLookupBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = lookupBatchId.trim();
    if (!isUuidString(trimmed)) {
      setLookupError("Masukkan UUID batch broadcast yang valid.");
      return;
    }
    if (lookupLoading) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const response = await pollBatchStatus(trimmed);
      const ref = loadStoredBatchRefs(operator.id).find((r) => r.id === trimmed);
      const merged = mergeBatchRecoveryMeta(response.batch, ref);
      saveStoredBatchRef(operator.id, toStoredBatchRef(merged));
      applyServerBatches([merged]);
      if (response.backendBatch) {
        const nextStatus = response.backendBatch.status;
        setBackendStatusById((prev) => ({ ...prev, [merged.id]: nextStatus }));
      }
      setExpandedBatchId(merged.id);
      setCurrentPage(1);
      setLookupBatchId("");
    } catch (error: unknown) {
      setLookupError(
        toBroadcastServiceError(
          error,
          "Batch dengan UUID tersebut tidak ditemukan atau di luar cakupan wilayah Anda."
        ).message
      );
    } finally {
      setLookupLoading(false);
    }
  }

  function handleResetFilters() {
    setStatusFilter("all");
    setDateFrom("");
    setDateTo("");
    setCurrentPage(1);
  }

  const HeadingTag = embedded ? "h2" : "h1";
  const idPrefix = embedded ? "embedded-history" : "history";

  return (
    <div className="relative space-y-6">
      {!embedded ? <AmbientGlassBackdrop /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <HeadingTag className={embedded ? "text-xl font-bold text-navy" : "text-2xl font-bold text-navy"}>
            Riwayat &amp; Status Pengiriman Broadcast
          </HeadingTag>
          <p className="mt-1 text-sm text-muted">
            Log audit setiap batch SMS dan status pengiriman dari backend. Gunakan pemeriksaan batch UUID untuk memulihkan status batch terdahulu.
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

      {syncError && visibleBatches.length > 0 ? (
        <div
          role="alert"
          className="cuak-liquid-glass cuak-glass-tone-warn flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs text-ink"
        >
          <div className="flex items-start gap-2">
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
            <span>{syncError} Data riwayat yang sudah dimuat tetap ditampilkan.</span>
          </div>
          <button
            type="button"
            onClick={syncFromServer}
            className="cuak-liquid-btn min-h-11 px-3.5 text-xs font-semibold text-status-warn hover:text-navy"
          >
            Coba Sinkronkan Lagi
          </button>
        </div>
      ) : null}

      <BroadcastHistoryToolbar
        idPrefix={idPrefix}
        totalCount={visibleBatches.length}
        filteredCount={filteredBatches.length}
        statusFilter={statusFilter}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onChangeStatusFilter={(value) => {
          setStatusFilter(value);
          setCurrentPage(1);
        }}
        onChangeDateFrom={(value) => {
          setDateFrom(value);
          setCurrentPage(1);
        }}
        onChangeDateTo={(value) => {
          setDateTo(value);
          setCurrentPage(1);
        }}
        onResetFilters={handleResetFilters}
        lookupBatchId={lookupBatchId}
        lookupLoading={lookupLoading}
        lookupError={lookupError}
        onChangeLookupBatchId={(value) => {
          setLookupBatchId(value);
          if (lookupError) setLookupError(null);
        }}
        onSubmitLookup={handleLookupBatch}
      />

      {syncingList && visibleBatches.length === 0 ? (
        <LoadingPanel label="Memuat riwayat broadcast dari server..." />
      ) : syncError && visibleBatches.length === 0 ? (
        <ErrorPanel
          title="Gagal menyinkronkan riwayat broadcast"
          message={syncError}
          onRetry={syncFromServer}
        />
      ) : paginated.length === 0 ? (
        <EmptyPanel
          variant="glass"
          title={
            hasActiveFilter
              ? "Tidak ada batch yang cocok dengan filter ini"
              : "Belum ada riwayat batch broadcast pada sesi ini"
          }
          description={
            hasActiveFilter
              ? "Ubah status atau rentang tanggal WIB, atau reset filter untuk melihat seluruh batch."
              : "Kirim broadcast baru di halaman Broadcast atau periksa batch terdahulu menggunakan form UUID di atas."
          }
          actionLabel={hasActiveFilter ? "Reset Filter" : undefined}
          onAction={hasActiveFilter ? handleResetFilters : undefined}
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
              isBackendBatch={isUuidString(batch.id)}
              backendStatus={backendStatusById[batch.id]}
              onToggleExpand={() =>
                setExpandedBatchId((prev) => (prev === batch.id ? null : batch.id))
              }
              onPollStatus={handlePollStatus}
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
                className="cuak-liquid-btn min-h-11 px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="cuak-liquid-btn min-h-11 px-4 font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
