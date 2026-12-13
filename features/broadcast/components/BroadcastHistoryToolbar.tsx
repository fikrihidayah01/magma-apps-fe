"use client";

import type { FormEvent } from "react";
import { SosBeaconIcon } from "@/components/ui/Icons";
import { Select } from "@/components/ui/Select";
import {
  BROADCAST_HISTORY_STATUS_OPTIONS,
  isBatchDateRangeInvalid,
  type BroadcastHistoryStatusFilter,
} from "@/features/broadcast/broadcastHistoryUtils";

interface BroadcastHistoryToolbarProps {
  idPrefix: string;
  totalCount: number;
  filteredCount: number;
  statusFilter: BroadcastHistoryStatusFilter;
  dateFrom: string;
  dateTo: string;
  onChangeStatusFilter: (value: BroadcastHistoryStatusFilter) => void;
  onChangeDateFrom: (value: string) => void;
  onChangeDateTo: (value: string) => void;
  onResetFilters: () => void;
  lookupBatchId: string;
  lookupLoading: boolean;
  lookupError: string | null;
  onChangeLookupBatchId: (value: string) => void;
  onSubmitLookup: (event: FormEvent<HTMLFormElement>) => void;
}

export function BroadcastHistoryToolbar({
  idPrefix,
  totalCount,
  filteredCount,
  statusFilter,
  dateFrom,
  dateTo,
  onChangeStatusFilter,
  onChangeDateFrom,
  onChangeDateTo,
  onResetFilters,
  lookupBatchId,
  lookupLoading,
  lookupError,
  onChangeLookupBatchId,
  onSubmitLookup,
}: BroadcastHistoryToolbarProps) {
  const hasActiveFilter =
    statusFilter !== "all" || dateFrom !== "" || dateTo !== "";
  const dateRangeInvalid = isBatchDateRangeInvalid(dateFrom, dateTo);

  const statusOptions = BROADCAST_HISTORY_STATUS_OPTIONS.map((opt) =>
    opt.value === "all"
      ? { value: opt.value, label: `${opt.label} (${totalCount})` }
      : opt
  );

  return (
    <section
      aria-label="Filter dan pemulihan riwayat broadcast"
      className="cuak-liquid-glass relative z-20 space-y-4 p-4 sm:p-5"
    >
      <div className="grid gap-3 md:grid-cols-12 md:items-end">
        <div className="md:col-span-4">
          <label
            htmlFor={`${idPrefix}-status`}
            className="block text-xs font-semibold text-navy"
          >
            Status Pengiriman / Batch
          </label>
          <Select<BroadcastHistoryStatusFilter>
            id={`${idPrefix}-status`}
            value={statusFilter}
            options={statusOptions}
            onChange={onChangeStatusFilter}
            variant="glass"
            className="mt-1 w-full"
          />
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor={`${idPrefix}-date-from`}
            className="block text-xs font-semibold text-navy"
          >
            Dari Tanggal (WIB)
          </label>
          <input
            id={`${idPrefix}-date-from`}
            type="date"
            value={dateFrom}
            onChange={(e) => onChangeDateFrom(e.target.value)}
            className="cuak-glass-input mt-1 min-h-11 w-full px-3 text-sm text-navy"
          />
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor={`${idPrefix}-date-to`}
            className="block text-xs font-semibold text-navy"
          >
            Sampai Tanggal (WIB)
          </label>
          <input
            id={`${idPrefix}-date-to`}
            type="date"
            value={dateTo}
            onChange={(e) => onChangeDateTo(e.target.value)}
            className="cuak-glass-input mt-1 min-h-11 w-full px-3 text-sm text-navy"
          />
        </div>

        <div className="md:col-span-2">
          <button
            type="button"
            disabled={!hasActiveFilter}
            onClick={onResetFilters}
            className="cuak-liquid-btn min-h-11 w-full px-3.5 text-xs font-semibold text-navy hover:text-primary-strong disabled:pointer-events-none disabled:opacity-45"
          >
            Reset Filter
          </button>
        </div>
      </div>

      {dateRangeInvalid ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub cuak-glass-tone-warn flex items-start gap-2 p-3 text-xs text-status-warn"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Rentang tanggal tidak valid: Dari Tanggal melebihi Sampai Tanggal.
          </span>
        </div>
      ) : null}

      <div className="border-t border-navy/[0.08] pt-3">
        <form
          onSubmit={onSubmitLookup}
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor={`${idPrefix}-lookup`}
              className="block text-xs font-semibold text-navy"
            >
              Cek / Pulihkan Batch via UUID
            </label>
            <input
              id={`${idPrefix}-lookup`}
              type="text"
              value={lookupBatchId}
              onChange={(e) => onChangeLookupBatchId(e.target.value)}
              placeholder="Contoh: 22222222-2222-4222-8222-222222222222"
              className="cuak-glass-input mt-1 min-h-11 w-full px-3 font-mono text-xs text-navy placeholder:text-muted"
            />
          </div>
          <button
            type="submit"
            disabled={lookupLoading}
            className="cuak-liquid-btn min-h-11 shrink-0 px-4 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-50"
          >
            {lookupLoading ? "Memeriksa..." : "Periksa Batch"}
          </button>
        </form>

        {lookupError ? (
          <div
            role="alert"
            className="cuak-liquid-glass-sub cuak-glass-tone-critical mt-2 flex items-start gap-2 p-3 text-xs text-status-sos"
          >
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{lookupError}</span>
          </div>
        ) : null}

        <div className="cuak-glass-inset mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-xs text-muted">
          <span>
            Backend saat ini menyediakan pemeriksaan per batch ID (belum ada endpoint daftar riwayat lintas sesi). Referensi batch sesi ini disimpan sementara di browser tanpa data pribadi dan disegarkan dari server.
          </span>
          <span className="font-mono font-semibold text-navy">
            Menampilkan {filteredCount} dari {totalCount} batch
          </span>
        </div>
      </div>
    </section>
  );
}
