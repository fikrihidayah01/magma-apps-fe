"use client";

import Link from "next/link";
import {
  CheckMarkIcon,
  RefreshSpinIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
} from "@/components/ui/Icons";
import { Select, type SelectOption } from "@/components/ui/Select";
import {
  BROADCAST_CATEGORIES,
  BROADCAST_CATEGORY_LABELS,
  MAX_SMS_LENGTH,
  type ClientTemplateReadiness,
} from "@/features/broadcast/broadcastEditorUtils";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { AiBroadcastTemplateResult, BroadcastCategory } from "@/types/cuak";

interface AiTemplateWorkspacePanelProps {
  selectedCategory: BroadcastCategory;
  onSelectCategory: (category: BroadcastCategory) => void;
  readiness: ClientTemplateReadiness;
  generating: boolean;
  onGenerate: () => void;
  draft: {
    template: AiBroadcastTemplateResult;
    internalTitle: string;
    messageBody: string;
  } | null;
  trimmedLength: number;
  segments: number;
  onChangeTitle: (value: string) => void;
  onChangeBody: (value: string) => void;
  serverMissingFields: string[] | null;
  error: string | null;
  copyStatus: "idle" | "copied" | "failed";
  onCopyDraft: () => void;
  onHandoffToBroadcast: () => void;
}

const CATEGORY_OPTIONS: SelectOption<BroadcastCategory>[] =
  BROADCAST_CATEGORIES.map((cat) => ({
    value: cat,
    label: BROADCAST_CATEGORY_LABELS[cat],
  }));

export function AiTemplateWorkspacePanel({
  selectedCategory,
  onSelectCategory,
  readiness,
  generating,
  onGenerate,
  draft,
  trimmedLength,
  segments,
  onChangeTitle,
  onChangeBody,
  serverMissingFields,
  error,
  copyStatus,
  onCopyDraft,
  onHandoffToBroadcast,
}: AiTemplateWorkspacePanelProps) {
  const blockedFields =
    serverMissingFields && serverMissingFields.length > 0
      ? serverMissingFields
      : !readiness.ready
        ? readiness.missingFields
        : [];
  const canHandoff =
    Boolean(draft) &&
    (draft?.internalTitle.trim().length ?? 0) >= 3 &&
    trimmedLength >= 10;

  return (
    <section
      id="ai-template-workspace"
      aria-labelledby="ai-template-workspace-heading"
      className="cuak-liquid-glass space-y-5 p-5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="ai-template-workspace-heading"
            className="text-base font-bold text-navy"
          >
            Penyusunan Draft Pesan SMS AI
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Pilih kategori pesan untuk menyusun draft SMS berbasis konteks wilayah aktif, lalu tinjau dan bawa ke halaman Broadcast SMS untuk preview penerima dan konfirmasi kirim.
          </p>
        </div>
        {draft ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-primary-strong/30 bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-strong">
            <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              Draft AI: {BROADCAST_CATEGORY_LABELS[draft.template.category]} (Belum Disahkan)
            </span>
          </span>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label
            htmlFor="analysis-category-select"
            className="mb-1 block text-xs font-semibold text-navy"
          >
            Kategori Pesan Broadcast
          </label>
          <Select
            id="analysis-category-select"
            value={selectedCategory}
            options={CATEGORY_OPTIONS}
            onChange={onSelectCategory}
            variant="glass"
            ariaLabel="Pilih kategori pesan broadcast"
            className="w-full"
          />
        </div>

        <button
          type="button"
          disabled={generating || !readiness.ready}
          onClick={onGenerate}
          className="cuak-btn-primary inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshSpinIcon
            className={`h-4 w-4 ${generating ? "animate-spin" : ""}`}
          />
          <span>
            {generating ? "Menyusun Draft AI..." : "Buat Draft Pesan AI"}
          </span>
        </button>
      </div>

      {blockedFields.length > 0 ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub cuak-glass-tone-warn space-y-2 p-4 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <UnconfirmedQuestionIcon className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
            <div className="space-y-1">
              <p className="font-bold text-status-warn">
                Generator AI untuk kategori{" "}
                {BROADCAST_CATEGORY_LABELS[selectedCategory]} belum memenuhi syarat data
              </p>
              <ul className="list-disc space-y-0.5 pl-4 text-ink">
                {blockedFields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="pt-1">
            <Link
              href="/broadcast"
              className="cuak-liquid-btn inline-flex min-h-11 items-center justify-center px-4 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
            >
              Gunakan Broadcast Manual di /broadcast
            </Link>
          </div>
        </div>
      ) : (
        <div className="cuak-glass-inset flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs text-ink">
          <CheckMarkIcon className="h-4 w-4 shrink-0 text-status-safe" />
          <span>{readiness.message}</span>
        </div>
      )}

      {error && (!serverMissingFields || serverMissingFields.length === 0) ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-critical space-y-2 p-4 text-xs"
        >
          <div className="flex items-start gap-2.5 text-status-sos">
            <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-bold">Pembuatan draft AI gagal</p>
              <p className="text-ink">{error}</p>
            </div>
          </div>
          <Link
            href="/broadcast"
            className="cuak-liquid-btn inline-flex min-h-11 items-center justify-center px-4 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Lanjutkan ke Broadcast Manual
          </Link>
        </div>
      ) : null}

      {!draft && !generating ? (
        <div className="cuak-glass-inset rounded-xl p-4 text-xs text-muted">
          Belum ada draft pesan AI pada cakupan ini. Pilih kategori yang siap, lalu tekan &quot;Buat Draft Pesan AI&quot;. Anda tetap dapat membuka{" "}
          <Link href="/broadcast" className="font-semibold text-primary-strong underline">
            Broadcast SMS
          </Link>{" "}
          kapan saja untuk menulis pesan secara manual.
        </div>
      ) : null}

      {draft ? (
        <div className="space-y-4 border-t border-border/80 pt-4">
          {draft.template.category !== selectedCategory ? (
            <div
              role="status"
              className="cuak-liquid-glass-sub cuak-glass-tone-warn p-3 text-xs text-ink"
            >
              Draft di bawah ini dibuat untuk kategori{" "}
              <span className="font-semibold text-navy">
                {BROADCAST_CATEGORY_LABELS[draft.template.category]}
              </span>
              , sedangkan pilihan kategori saat ini adalah{" "}
              <span className="font-semibold text-navy">
                {BROADCAST_CATEGORY_LABELS[selectedCategory]}
              </span>
              . Klik &quot;Buat Draft Pesan AI&quot; untuk membuat ulang sesuai kategori baru.
            </div>
          ) : null}
          <div className="grid gap-4">
            <div>
              <label
                htmlFor="analysis-draft-title"
                className="mb-1 block text-xs font-semibold text-navy"
              >
                Judul Internal Draft (dapat disunting)
              </label>
              <input
                id="analysis-draft-title"
                type="text"
                value={draft.internalTitle}
                maxLength={80}
                onChange={(e) => onChangeTitle(e.target.value)}
                className="cuak-glass-input min-h-11 w-full px-3.5 py-2 text-sm text-navy"
              />
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="analysis-draft-body"
                  className="text-xs font-semibold text-navy"
                >
                  Isi Pesan SMS (dapat disunting sebelum dibawa ke Broadcast)
                </label>
                <span className="font-mono text-xs tabular-nums text-muted">
                  {trimmedLength}/{MAX_SMS_LENGTH} karakter | {segments} segmen SMS
                </span>
              </div>
              <textarea
                id="analysis-draft-body"
                rows={4}
                value={draft.messageBody}
                maxLength={MAX_SMS_LENGTH}
                onChange={(e) => onChangeBody(e.target.value)}
                className="cuak-glass-input w-full px-3.5 py-2.5 text-sm leading-relaxed text-navy"
              />
            </div>
          </div>

          <div className="cuak-glass-inset space-y-2 rounded-xl p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-navy">
                Landasan Data &amp; Peringatan AI
              </span>
              <span className="font-mono text-[11px] text-muted">
                {draft.template.modelId} | {formatTimeWib(draft.template.generatedAt)}
              </span>
            </div>
            {draft.template.groundingNotes.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-4 text-ink">
                {draft.template.groundingNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
            {draft.template.warnings.length > 0 ? (
              <div className="cuak-liquid-glass-sub cuak-glass-tone-warn p-2.5 text-ink">
                <p className="font-semibold text-status-warn">Peringatan AI:</p>
                <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                  {draft.template.warnings.map((warn) => (
                    <li key={warn}>{warn}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!canHandoff}
                onClick={onHandoffToBroadcast}
                className="cuak-btn-primary inline-flex min-h-11 items-center justify-center px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Bawa Draft ke Broadcast SMS
              </button>
              <button
                type="button"
                onClick={() => {
                  void onCopyDraft();
                }}
                className="cuak-liquid-btn inline-flex min-h-11 items-center justify-center px-4 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
              >
                Salin Teks Draft
              </button>
              <Link
                href="/broadcast"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface px-4 py-2 text-xs font-semibold text-navy transition hover:border-navy"
              >
                Buka Broadcast Manual
              </Link>
            </div>

            <span
              aria-live="polite"
              className="text-xs font-semibold text-navy"
            >
              {copyStatus === "copied"
                ? "Teks draft disalin ke papan klip."
                : copyStatus === "failed"
                  ? "Gagal menyalin otomatis; salin langsung dari kotak pesan."
                  : ""}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
