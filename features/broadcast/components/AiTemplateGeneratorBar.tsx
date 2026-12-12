"use client";

import {
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
} from "@/components/ui/Icons";
import {
  BROADCAST_CATEGORY_LABELS,
  type ClientTemplateReadiness,
} from "@/features/broadcast/broadcastEditorUtils";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type {
  AiBroadcastTemplateResult,
  BroadcastCategory,
} from "@/types/cuak";

interface AiTemplateGeneratorBarProps {
  modeTab: "manual" | "ai";
  onChangeModeTab: (tab: "manual" | "ai") => void;
  selectedCategory: BroadcastCategory;
  readiness: ClientTemplateReadiness;
  isAiDraft: boolean;
  aiDraftConfirmed: boolean;
  lastTemplate: AiBroadcastTemplateResult | null;
  serverMissingFields: string[] | null;
  error: string | null;
  onSwitchToManualTemplate: (category: BroadcastCategory) => void;
}

export function AiTemplateGeneratorBar({
  modeTab,
  onChangeModeTab,
  selectedCategory,
  readiness,
  isAiDraft,
  aiDraftConfirmed,
  lastTemplate,
  serverMissingFields,
  error,
  onSwitchToManualTemplate,
}: AiTemplateGeneratorBarProps) {
  const blockedFields =
    serverMissingFields && serverMissingFields.length > 0
      ? serverMissingFields
      : !readiness.ready
        ? readiness.missingFields
        : [];

  const tabs: Array<{ id: "manual" | "ai"; label: string; dot?: boolean }> = [
    { id: "manual", label: "Template Manual" },
    { id: "ai", label: "Generator AI", dot: isAiDraft },
  ];

  function handleTabClick(tabId: "manual" | "ai") {
    onChangeModeTab(tabId);
    if (tabId === "manual" && isAiDraft) {
      onSwitchToManualTemplate(selectedCategory);
    }
  }

  return (
    <div className="cuak-liquid-glass-sub space-y-3 p-4">
      <div
        role="tablist"
        aria-label="Mode sumber template pesan"
        className="cuak-glass-inset grid grid-cols-2 gap-1 rounded-full p-1"
      >
        {tabs.map((tab) => {
          const selected = modeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleTabClick(tab.id)}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 px-3 text-xs font-semibold transition ${
                selected
                  ? "cuak-liquid-btn text-primary-strong"
                  : "rounded-full text-navy hover:bg-white/45"
              }`}
            >
              <span>{tab.label}</span>
              {tab.dot ? (
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full bg-primary-strong"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {modeTab === "manual" ? (
        <div role="tabpanel" className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-bold text-navy">
                Template Manual Operator
              </span>
              <p className="text-[11px] text-muted">
                Pilih kategori pada dropdown Kategori Pesan di bawah lalu sunting judul dan isi pesan SMS secara langsung.
              </p>
            </div>
            {!isAiDraft ? (
              <span className="rounded-full border border-white/80 bg-white/55 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                Mode: Manual Operator
              </span>
            ) : null}
          </div>
          <p className="text-[11px] text-muted">
            Dapat dikirim langsung tanpa proses verifikasi draft AI.
          </p>
        </div>
      ) : (
        <div role="tabpanel" className="space-y-3 pt-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="block text-xs font-bold text-navy">
                Generator Draft Pesan AI Berdasarkan Konteks Wilayah
              </span>
              <p className="text-[11px] text-muted">
                Pilih kategori di dropdown Kategori Pesan lalu klik tombol Generate Draft AI di sebelah kanan dropdown.
              </p>
            </div>

            {isAiDraft ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-strong/25 bg-primary-soft/85 px-3 py-1 text-xs font-semibold text-primary-strong">
                <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Draft AI Aktif
                  {aiDraftConfirmed
                    ? " (Disahkan)"
                    : " (Perlu tinjauan & konfirmasi operator)"}
                </span>
              </span>
            ) : (
              <span className="text-xs font-medium text-muted">
                Belum ada draft AI aktif
              </span>
            )}
          </div>

          {blockedFields.length > 0 ? (
            <div
              role="alert"
              className="cuak-liquid-glass-sub cuak-glass-tone-warn p-3 text-xs"
            >
              <div className="flex items-start gap-2">
                <UnconfirmedQuestionIcon className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
                <div className="space-y-1">
                  <p className="font-bold text-status-warn">
                    Pembuatan draft AI untuk kategori{" "}
                    {BROADCAST_CATEGORY_LABELS[selectedCategory]} diblokir
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4 text-ink">
                    {blockedFields.map((field) => (
                      <li key={field}>{field}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : null}

          {error && (!serverMissingFields || serverMissingFields.length === 0) ? (
            <div
              role="alert"
              className="cuak-liquid-glass-sub cuak-glass-tone-critical flex items-start gap-2 p-3 text-xs text-status-sos"
            >
              <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {isAiDraft && lastTemplate ? (
            <div className="cuak-glass-inset space-y-2 rounded-xl p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-navy">
                  Catatan Landasan Data (Grounding)
                </span>
                <span className="font-mono text-[11px] text-muted">
                  {lastTemplate.modelId} | {formatTimeWib(lastTemplate.generatedAt)}
                </span>
              </div>
              {lastTemplate.groundingNotes.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-4 text-ink">
                  {lastTemplate.groundingNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
              {lastTemplate.warnings.length > 0 ? (
                <div className="cuak-liquid-glass-sub cuak-glass-tone-warn p-2.5 text-ink">
                  <p className="font-semibold text-status-warn">Peringatan AI:</p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                    {lastTemplate.warnings.map((warn) => (
                      <li key={warn}>{warn}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export { BroadcastEditorSection } from "@/features/broadcast/components/BroadcastEditorSection";
