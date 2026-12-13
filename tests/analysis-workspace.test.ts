import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  clearAllAnalysisDraftHandoffs,
  consumeAnalysisDraftHandoff,
  sanitizeAnalysisDraftHandoff,
  saveAnalysisDraftHandoff,
} from "@/features/analysis/analysisHandoffUtils";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function createMockSessionStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key) ?? null : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const prevWindow = (globalThis as { window?: unknown }).window;

afterEach(() => {
  if (prevWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

describe("Analysis Workspace & Draft Handoff", () => {
  it("sanitizeAnalysisDraftHandoff strips PII/extra keys, supports aid_info, and falls back on invalid category", () => {
    const clean = sanitizeAnalysisDraftHandoff({
      category: "aid_info",
      internalTitle: "  Informasi Bantuan Kec. Pronojiwo  ",
      messageBody: "  Informasi bantuan resmi tersedia melalui posko kecamatan.  ",
      isAiDraft: true,
      createdAt: "2026-12-13T10:00:00Z",
      phone_e164: "+628123456789",
      recipients: ["+628111"],
      token: "secret-jwt",
      latitude: -8.2,
    });

    assert.ok(clean);
    assert.equal(clean.category, "aid_info");
    assert.equal(clean.internalTitle, "Informasi Bantuan Kec. Pronojiwo");
    assert.equal("phone_e164" in clean, false);
    assert.equal("recipients" in clean, false);
    assert.equal("token" in clean, false);
    assert.equal("latitude" in clean, false);

    const invalidCat = sanitizeAnalysisDraftHandoff({
      category: "unknown_cat",
      internalTitle: "Judul Valid",
      messageBody: "Isi pesan valid minimal sepuluh karakter.",
    });
    assert.equal(invalidCat?.category, "hazard_info");

    assert.equal(
      sanitizeAnalysisDraftHandoff({
        category: "aid_info",
        internalTitle: "   ",
        messageBody: "Isi pesan valid.",
      }),
      null
    );
  });

  it("saveAnalysisDraftHandoff / consumeAnalysisDraftHandoff is single-consume and cleared by clearAllAnalysisDraftHandoffs", () => {
    const sessionStorage = createMockSessionStorage();
    (globalThis as { window: { sessionStorage: Storage } }).window = {
      sessionStorage,
    };

    const saved = saveAnalysisDraftHandoff("op-1", {
      category: "aid_info",
      internalTitle: "Informasi Bantuan Resmi",
      messageBody: "Koordinasi bantuan logistik dibuka di Balai Kecamatan.",
      isAiDraft: true,
      createdAt: "2026-12-13T10:00:00Z",
    });
    assert.equal(saved, true);

    const consumed = consumeAnalysisDraftHandoff("op-1");
    assert.equal(consumed?.category, "aid_info");
    assert.equal(consumeAnalysisDraftHandoff("op-1"), null);

    saveAnalysisDraftHandoff("op-1", {
      category: "hazard_info",
      internalTitle: "Peringatan",
      messageBody: "Pantau informasi resmi MAGMA Indonesia.",
      isAiDraft: true,
      createdAt: "2026-12-13T10:00:00Z",
    });
    saveAnalysisDraftHandoff("op-2", {
      category: "checkin_request",
      internalTitle: "Check-in",
      messageBody: "Konfirmasi kondisi keselamatan Anda melalui CUAK.",
      isAiDraft: true,
      createdAt: "2026-12-13T10:00:00Z",
    });

    clearAllAnalysisDraftHandoffs();
    assert.equal(consumeAnalysisDraftHandoff("op-1"), null);
    assert.equal(consumeAnalysisDraftHandoff("op-2"), null);
  });

  it("app/(console)/analysis/page.tsx renders live AnalysisView and ConsoleShell/useBroadcastController wire handoff cleanup", () => {
    const pageSrc = fs.readFileSync(
      path.join(REPO_ROOT, "app/(console)/analysis/page.tsx"),
      "utf8"
    );
    assert.equal(pageSrc.includes("<AnalysisView />"), true);
    assert.equal(pageSrc.includes('title: "Analisis AI & Evakuasi"'), true);

    const shellSrc = fs.readFileSync(
      path.join(REPO_ROOT, "components/layout/ConsoleShell.tsx"),
      "utf8"
    );
    assert.equal(shellSrc.includes("clearAllAnalysisDraftHandoffs()"), true);

    const controllerSrc = fs.readFileSync(
      path.join(REPO_ROOT, "features/broadcast/useBroadcastController.ts"),
      "utf8"
    );
    assert.equal(controllerSrc.includes("consumeAnalysisDraftHandoff(operator.id)"), true);
    assert.equal(controllerSrc.includes("aiDraftConfirmed: false"), true);

    const workspacePanelSrc = fs.readFileSync(
      path.join(REPO_ROOT, "features/analysis/components/AiTemplateWorkspacePanel.tsx"),
      "utf8"
    );
    assert.equal(workspacePanelSrc.includes("BROADCAST_CATEGORY_LABELS[draft.template.category]"), true);
    assert.equal(workspacePanelSrc.includes("draft.template.category !== selectedCategory"), true);
  });
});
