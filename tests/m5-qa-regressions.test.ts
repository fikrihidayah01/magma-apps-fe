import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

describe("M5 Polish & QA Regressions", () => {
  it("MonitoringView syncs inspector/legend with visibleScopedHazards while preserving scopedHazards for distance & map dedup", () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, "features", "monitoring", "MonitoringView.tsx"),
      "utf8"
    );
    const lines = src.split(/\r?\n/);
    assert.ok(lines.length <= 400, `MonitoringView.tsx exceeds 400 lines (${lines.length})`);

    const visibleIdx = src.indexOf("const visibleScopedHazards = useMemo");
    const selectedIdx = src.indexOf("const selectedHazard =");
    assert.ok(visibleIdx > 0 && selectedIdx > visibleIdx);
    assert.equal(src.includes("visibleScopedHazards.find("), true);
    assert.equal(src.includes("calculateMemberHazardDistances(uniqueFilteredMembers, scopedHazards"), true);
    assert.equal(src.includes("hazards={scopedHazards}"), true);

    const scopedPropMatches = src.match(/scopedHazards=\{visibleScopedHazards\}/g) ?? [];
    assert.equal(scopedPropMatches.length, 2);
  });

  it("useBroadcastController, BroadcastView, and LatestBatchSummaryCard surface pollError inline", () => {
    const ctrlSrc = fs.readFileSync(
      path.join(REPO_ROOT, "features", "broadcast", "useBroadcastController.ts"),
      "utf8"
    );
    assert.equal(ctrlSrc.includes("const [pollError, setPollError] = useState"), true);
    assert.equal(ctrlSrc.includes("if (res.pollError) setPollError(res.pollError)"), true);
    assert.equal(ctrlSrc.includes("void pollOnce(latestBatch.id).catch(() => undefined)"), true);
    assert.ok(ctrlSrc.split(/\r?\n/).length <= 400);

    const viewSrc = fs.readFileSync(
      path.join(REPO_ROOT, "features", "broadcast", "BroadcastView.tsx"),
      "utf8"
    );
    assert.equal(viewSrc.includes("pollError={c.pollError}"), true);

    const cardSrc = fs.readFileSync(
      path.join(REPO_ROOT, "features", "broadcast", "components", "LatestBatchSummaryCard.tsx"),
      "utf8"
    );
    assert.equal(cardSrc.includes("pollError?: string | null"), true);
    assert.equal(cardSrc.includes('role="alert"'), true);
  });
});
