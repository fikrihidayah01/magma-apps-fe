"use client";

import { BroadcastWaveIcon, RefreshSpinIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { Select } from "@/components/ui/Select";
import {
  BROADCAST_CATEGORIES,
  BROADCAST_CATEGORY_LABELS,
  MAX_SMS_LENGTH,
  type ClientTemplateReadiness,
  type EditorDraftState,
} from "@/features/broadcast/broadcastEditorUtils";
import { AiTemplateGeneratorBar } from "@/features/broadcast/components/AiTemplateGeneratorBar";
import type {
  AiBroadcastTemplateResult,
  BroadcastCategory,
} from "@/types/cuak";

export interface BroadcastEditorSectionProps {
  modeTab: "manual" | "ai";
  onChangeModeTab: (tab: "manual" | "ai") => void;
  draft: EditorDraftState;
  readiness: ClientTemplateReadiness;
  generating: boolean;
  lastTemplate: AiBroadcastTemplateResult | null;
  serverMissingFields: string[] | null;
  templateError: string | null;
  trimmedLength: number;
  segments: number;
  submitError: string | null;
  canOpenReview: boolean;
  onSelectCategory: (category: BroadcastCategory) => void;
  onGenerateAi: () => void;
  onSwitchToManualTemplate: (category: BroadcastCategory) => void;
  onChangeTitle: (value: string) => void;
  onChangeBody: (value: string) => void;
  onOpenReview: () => void;
}

export function BroadcastEditorSection({
  modeTab,
  onChangeModeTab,
  draft,
  readiness,
  generating,
  lastTemplate,
  serverMissingFields,
  templateError,
  trimmedLength,
  segments,
  submitError,
  canOpenReview,
  onSelectCategory,
  onGenerateAi,
  onSwitchToManualTemplate,
  onChangeTitle,
  onChangeBody,
  onOpenReview,
}: BroadcastEditorSectionProps) {
  const isGenerateDisabled = generating || !readiness.ready;

  return (
    <section className="cuak-liquid-glass space-y-4 p-5 lg:col-span-3">
      <h2 className="text-base font-bold text-navy">
        2. Editor Pesan &amp; Generator Template AI
      </h2>

      <AiTemplateGeneratorBar
        modeTab={modeTab}
        onChangeModeTab={onChangeModeTab}
        selectedCategory={draft.category}
        readiness={readiness}
        isAiDraft={draft.isAiDraft}
        aiDraftConfirmed={draft.aiDraftConfirmed}
        lastTemplate={lastTemplate}
        serverMissingFields={serverMissingFields}
        error={templateError}
        onSwitchToManualTemplate={onSwitchToManualTemplate}
      />

      <div className="space-y-4">
        <div>
          <label
            htmlFor="broadcast-title"
            className="block text-xs font-semibold text-navy"
          >
            Judul Internal Batch
          </label>
          <input
            id="broadcast-title"
            type="text"
            maxLength={80}
            value={draft.internalTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="Judul catatan internal operator"
            className="cuak-glass-input mt-1 min-h-11 w-full px-3.5 text-sm text-navy placeholder:text-muted"
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="broadcast-category"
              className="block text-xs font-semibold text-navy"
            >
              Kategori Pesan
            </label>
            <Select<BroadcastCategory>
              id="broadcast-category"
              value={draft.category}
              options={BROADCAST_CATEGORIES.map((key) => ({
                value: key,
                label: BROADCAST_CATEGORY_LABELS[key],
              }))}
              onChange={onSelectCategory}
              variant="glass"
              className="mt-1 w-full"
            />
          </div>

          {modeTab === "ai" ? (
            <button
              type="button"
              disabled={isGenerateDisabled}
              onClick={onGenerateAi}
              className="cuak-liquid-btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <RefreshSpinIcon
                className={`h-4 w-4 ${generating ? "animate-spin" : ""}`}
              />
              <span>
                {generating
                  ? "Menyusun Draft AI..."
                  : draft.isAiDraft
                    ? "Regenerate Draft AI"
                    : "Generate Draft AI"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSwitchToManualTemplate(draft.category)}
              className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
            >
              <span>Terapkan Template Dasar</span>
            </button>
          )}
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="broadcast-body"
            className="block text-xs font-semibold text-navy"
          >
            Isi Pesan SMS
          </label>
          <span className="font-mono text-xs text-muted">
            {trimmedLength}/{MAX_SMS_LENGTH} karakter | Estimasi {segments} segmen SMS
          </span>
        </div>
        <textarea
          id="broadcast-body"
          rows={5}
          maxLength={MAX_SMS_LENGTH}
          value={draft.messageBody}
          onChange={(e) => onChangeBody(e.target.value)}
          placeholder="Tulis instruksi singkat dan jelas..."
          className="cuak-glass-input mt-1.5 w-full p-3 text-sm text-navy placeholder:text-muted"
        />
      </div>

      {submitError ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-critical flex items-start gap-2 p-3 text-xs text-status-sos"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy/[0.08] pt-4">
        <p className="text-xs text-muted">
          Pengiriman aktual hanya dijalankan setelah dialog konfirmasi eksplisit.
        </p>
        <button
          type="button"
          disabled={!canOpenReview}
          onClick={onOpenReview}
          className="cuak-liquid-btn-primary inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <BroadcastWaveIcon className="h-4 w-4" />
          <span>Review &amp; Konfirmasi Kirim</span>
        </button>
      </div>
    </section>
  );
}
