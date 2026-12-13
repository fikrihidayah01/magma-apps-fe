import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  BROADCAST_SUB_ITEMS,
  SECONDARY_NAV_ITEMS,
  TOP_NAV_ITEMS,
  isNavRouteActive,
} from "@/components/layout/sidebarNavItems";
import { buildDashboardKpiViewModel } from "@/features/dashboard/dashboardKpiHelpers";
import type { OperatorDashboardSnapshot } from "@/types/cuak";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function makeSnapshot(
  overrides: Partial<OperatorDashboardSnapshot> = {}
): OperatorDashboardSnapshot {
  return {
    sourceMode: "live",
    asOf: "2026-12-13T10:00:00Z",
    freshnessCutoff: "2026-12-13T09:30:00Z",
    kpi: {
      users: 30,
      families: 12,
      safe: 20,
      sos: 2,
      unconfirmed: 8,
      gpsStale: 5,
    },
    districts: {},
    locationUnknown: null,
    hazardSources: [],
    ...overrides,
  };
}

describe("M2 Dashboard KPIs, ConsoleShell & SidebarNav Regressions", () => {
  it("buildDashboardKpiViewModel preserves null snapshot & locationUnknown=null without fabricating 0", () => {
    const emptyVm = buildDashboardKpiViewModel(null);
    assert.equal(emptyVm.hasSnapshot, false);
    assert.equal(emptyVm.families, null);
    assert.equal(emptyVm.users, null);
    assert.equal(emptyVm.gpsStale, null);
    assert.equal(emptyVm.locationUnknown, null);
    assert.equal(emptyVm.locationUnknownText, "Tidak tersedia");

    const nullLocVm = buildDashboardKpiViewModel(
      makeSnapshot({ locationUnknown: null })
    );
    assert.equal(nullLocVm.hasSnapshot, true);
    assert.equal(nullLocVm.families, 12);
    assert.equal(nullLocVm.users, 30);
    assert.equal(nullLocVm.sos, 2);
    assert.equal(nullLocVm.unconfirmed, 8);
    assert.equal(nullLocVm.safe, 20);
    assert.equal(nullLocVm.exclusiveSafetyTotal, 30);
    assert.equal(nullLocVm.gpsStale, 5);
    assert.equal(nullLocVm.locationUnknown, null);
    assert.equal(nullLocVm.locationUnknownText, "Tidak tersedia");
    assert.equal(nullLocVm.hasTelemetryOverlap, true);

    const numericLocVm = buildDashboardKpiViewModel(
      makeSnapshot({ locationUnknown: 3 })
    );
    assert.equal(numericLocVm.locationUnknown, 3);
    assert.equal(numericLocVm.locationUnknownText, "3");
  });

  it("sidebarNavItems includes /analysis and matches active routes accurately", () => {
    const allHrefs = [
      ...TOP_NAV_ITEMS.map((i) => i.href),
      ...BROADCAST_SUB_ITEMS.map((i) => i.href),
      ...SECONDARY_NAV_ITEMS.map((i) => i.href),
    ];
    assert.deepEqual(allHrefs, [
      "/dashboard",
      "/monitoring",
      "/families",
      "/broadcast",
      "/broadcast/history",
      "/analysis",
    ]);
    assert.equal(isNavRouteActive("/analysis", "/analysis"), true);
    assert.equal(isNavRouteActive("/families/fam-1", "/families"), true);
    assert.equal(isNavRouteActive("/broadcast/history", "/broadcast"), true);
    assert.equal(isNavRouteActive("/dashboard", "/analysis"), false);
  });

  it("ConsoleShell, ConsoleTopbar, DashboardView, DashboardTables & globals.css enforce M2 layout invariants", () => {
    const shellSource = fs.readFileSync(
      path.join(REPO_ROOT, "components", "layout", "ConsoleShell.tsx"),
      "utf8"
    );
    assert.equal(shellSource.includes("w-60"), true);
    assert.equal(shellSource.includes("lg:pl-60"), true);
    assert.equal(shellSource.includes("z-[600]"), true);
    assert.equal(shellSource.includes("<ConsoleTopbar"), true);
    assert.equal(shellSource.includes("relative z-0"), true);
    assert.equal(shellSource.includes("w-72"), false);
    assert.equal(shellSource.includes("lg:pl-72"), false);

    const topbarSource = fs.readFileSync(
      path.join(REPO_ROOT, "components", "layout", "ConsoleTopbar.tsx"),
      "utf8"
    );
    for (const token of [
      "RegionScopeControls",
      "lastRefreshedAt",
      "Belum Sinkron",
      "refreshNow",
      "onLogout",
      "min-h-11",
      "z-[480]",
    ]) {
      assert.equal(
        topbarSource.includes(token),
        true,
        `Missing "${token}" in ConsoleTopbar.tsx`
      );
    }

    const consoleCtxSource = fs.readFileSync(
      path.join(REPO_ROOT, "features", "console", "ConsoleContext.tsx"),
      "utf8"
    );
    assert.equal(consoleCtxSource.includes("setLastRefreshedAt"), false);

    const dashboardViewSource = fs.readFileSync(
      path.join(REPO_ROOT, "features", "dashboard", "DashboardView.tsx"),
      "utf8"
    );
    assert.equal(dashboardViewSource.includes("<DashboardKpiStrip"), true);
    assert.equal(dashboardViewSource.includes("useLiveSummary"), false);
    assert.equal(
      dashboardViewSource.includes("uniqueFilteredMembers.length"),
      false
    );

    const tablesSource = fs.readFileSync(
      path.join(REPO_ROOT, "features", "dashboard", "DashboardTables.tsx"),
      "utf8"
    );
    assert.equal(tablesSource.includes('"simulation"'), false);

    const globalsContent = fs.readFileSync(
      path.join(REPO_ROOT, "app", "globals.css"),
      "utf8"
    );
    assert.equal(globalsContent.includes("242, 114, 56"), false);
    assert.equal(globalsContent.includes("#cf4810"), true);
    const globalsLines = globalsContent.split(/\r?\n/).length;
    assert.ok(globalsLines <= 400, `globals.css is ${globalsLines} lines`);
  });
});
