"use client";

import Link from "next/link";
import { CardTitleWithInfo } from "@/components/ui/CardTitleWithInfo";
import { CloseXIcon } from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import { DistancePanel } from "@/features/monitoring/DistancePanel";
import { HazardInspectorPanel } from "@/features/monitoring/HazardInspectorPanel";
import { MapBasemapSwitcher } from "@/features/monitoring/MapBasemapSwitcher";
import { MonitoringStatusBanners } from "@/features/monitoring/MonitoringStatusBanners";
import type { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";
import type { BasemapId } from "@/features/monitoring/mapBasemaps";
import type {
  FamilyMemberRecord,
  MagmaHazardRecord,
  MemberHazardDistance,
  RegionFilterState,
  WmsLayerLoadState,
} from "@/types/cuak";

export type MonitoringPanelTab = "layer" | "jarak";

interface MonitoringRightPanelProps {
  activeTab: MonitoringPanelTab;
  onChangeTab: (tab: MonitoringPanelTab) => void;
  onClose: () => void;
  basemapId: BasemapId;
  onBasemapChange: (id: BasemapId) => void;
  magma: ReturnType<typeof useMagmaData>;
  filter: RegionFilterState;
  onUpdateRadiusFilter: (partial: Partial<RegionFilterState>) => void;
  onResetRegionFilter: () => void;
  uniqueFilteredCount: number;
  unlocatedCount: number;
  memberDistances: MemberHazardDistance[];
  selectedMember: FamilyMemberRecord | null;
  selectedHazard: MagmaHazardRecord | null;
  scopedHazards: MagmaHazardRecord[];
  showHazardLayer: boolean;
  showMemberLayer: boolean;
  enabledWmsLayers: string[];
  wmsStatusMap: Record<string, WmsLayerLoadState>;
  wmsCheckedAt: string | null;
  hasUnavailableWms: boolean;
  basemapError: boolean;
  isLocalReferenceFallback: boolean;
  onToggleWmsLayer: (layerId: string) => void;
  onRetryWmsLayer: (layerId: string) => void;
  onToggleHazardLayer: (checked: boolean) => void;
  onToggleMemberLayer: (checked: boolean) => void;
  onSelectMember: (id: string) => void;
  onSelectHazard: (id: string) => void;
}

export function MonitoringRightPanel({
  activeTab,
  onChangeTab,
  onClose,
  basemapId,
  onBasemapChange,
  magma,
  filter,
  onUpdateRadiusFilter,
  onResetRegionFilter,
  uniqueFilteredCount,
  unlocatedCount,
  memberDistances,
  selectedMember,
  selectedHazard,
  scopedHazards,
  showHazardLayer,
  showMemberLayer,
  enabledWmsLayers,
  wmsStatusMap,
  wmsCheckedAt,
  hasUnavailableWms,
  basemapError,
  isLocalReferenceFallback,
  onToggleWmsLayer,
  onRetryWmsLayer,
  onToggleHazardLayer,
  onToggleMemberLayer,
  onSelectMember,
  onSelectHazard,
}: MonitoringRightPanelProps) {
  const hasLayerNotice =
    filter.useRadiusFilter ||
    magma.combinedStatus.isDegraded ||
    hasUnavailableWms ||
    basemapError;

  const tabs: Array<{ id: MonitoringPanelTab; label: string; dot?: boolean }> = [
    { id: "layer", label: "Layer & Filter", dot: hasLayerNotice },
    { id: "jarak", label: "Warga" },
  ];

  return (
    <aside
      aria-label="Panel kontrol monitoring peta"
      className="cuak-liquid-glass flex w-full shrink-0 flex-col overflow-hidden border-t border-white/80 md:absolute md:top-3 md:right-3 md:bottom-3 md:z-[455] md:w-[320px] md:rounded-2xl xl:w-[350px] 2xl:w-[370px]"
    >
      <div className="border-b border-white/60 bg-white/30 px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base font-bold leading-snug text-navy">
              Monitoring Peta MAGMA
            </h1>
            <p className="mt-0.5 font-mono text-[11px] font-medium text-muted">
              {uniqueFilteredCount} warga | {magma.volcanoes.length} G. Api |{" "}
              {magma.earthquakes.length} Gempa
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Sembunyikan panel kanan"
            className="cuak-liquid-btn inline-flex h-9 w-9 shrink-0 items-center justify-center text-navy hover:text-primary-strong"
          >
            <CloseXIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="border-b border-white/60 bg-white/20 px-3 py-2">
        <div
          role="tablist"
          aria-label="Bagian panel kanan"
          className="cuak-glass-inset grid grid-cols-2 gap-1 rounded-full p-1"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 px-2 text-xs font-semibold transition ${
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
      </div>

      <div role="tabpanel" className="cuak-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {activeTab === "layer" ? (
          <>
            <section className="cuak-liquid-glass-sub relative z-30 p-4">
              <CardTitleWithInfo
                title="Gaya Peta Dasar"
                description="Pilih tampilan basemap yang paling kontras untuk pemantauan wilayah."
                compact
                className="mb-2.5"
              />
              <MapBasemapSwitcher value={basemapId} onChange={onBasemapChange} />
            </section>

            <section className="cuak-liquid-glass-sub relative z-20 p-4">
              <CardTitleWithInfo
                title="Cakupan Wilayah & Kecamatan"
                description="Saring wilayah kabupaten dan kecamatan untuk cakupan marker warga serta fokus peta."
                compact
                className="mb-2.5"
              />
              <RegionScopeControls
                idPrefix="monitoring"
                variant="glass"
                layout="stacked"
              />
            </section>

            <MonitoringStatusBanners
              magmaStatus={magma.combinedStatus}
              isRefreshing={magma.isRefreshing}
              onRefreshMagma={magma.refresh}
              hasUnavailableWms={hasUnavailableWms}
              enabledWmsLayers={enabledWmsLayers}
              wmsStatusMap={wmsStatusMap}
              onRetryWmsLayer={onRetryWmsLayer}
              basemapError={basemapError}
              filter={filter}
              uniqueFilteredCount={uniqueFilteredCount}
              onUpdateRadiusFilter={onUpdateRadiusFilter}
              onResetRegionFilter={onResetRegionFilter}
            />

            <HazardInspectorPanel
              sectionMode="controls"
              selectedMember={selectedMember}
              selectedEarthquake={null}
              selectedHazard={selectedHazard}
              scopedHazards={scopedHazards}
              parentFamily={null}
              showHazardLayer={showHazardLayer}
              showMemberLayer={showMemberLayer}
              volcanoCount={magma.volcanoes.length}
              earthquakeCount={magma.earthquakes.length}
              magmaStatus={magma.combinedStatus}
              enabledWmsLayers={enabledWmsLayers}
              wmsStatusMap={wmsStatusMap}
              wmsCheckedAt={wmsCheckedAt}
              onToggleWmsLayer={onToggleWmsLayer}
              onRetryWmsLayer={onRetryWmsLayer}
              onToggleHazardLayer={onToggleHazardLayer}
              onToggleMemberLayer={onToggleMemberLayer}
              onSelectHazard={onSelectHazard}
            />

            <HazardInspectorPanel
              sectionMode="sources"
              selectedMember={selectedMember}
              selectedEarthquake={null}
              selectedHazard={selectedHazard}
              scopedHazards={scopedHazards}
              parentFamily={null}
              showHazardLayer={showHazardLayer}
              showMemberLayer={showMemberLayer}
              volcanoCount={magma.volcanoes.length}
              earthquakeCount={magma.earthquakes.length}
              magmaStatus={magma.combinedStatus}
              enabledWmsLayers={enabledWmsLayers}
              wmsStatusMap={wmsStatusMap}
              wmsCheckedAt={wmsCheckedAt}
              onToggleWmsLayer={onToggleWmsLayer}
              onRetryWmsLayer={onRetryWmsLayer}
              onToggleHazardLayer={onToggleHazardLayer}
              onToggleMemberLayer={onToggleMemberLayer}
              onSelectHazard={onSelectHazard}
            />
          </>
        ) : null}

        {activeTab === "jarak" ? (
          <>
            <DistancePanel
              distances={memberDistances}
              selectedMemberId={selectedMember?.id ?? null}
              selectedHazard={selectedHazard}
              isLocalReferenceFallback={isLocalReferenceFallback}
              useRadiusFilter={filter.useRadiusFilter}
              onSelectMember={onSelectMember}
            />

            {unlocatedCount > 0 ? (
              <p className="cuak-liquid-glass-sub px-3 py-2 text-xs text-muted">
                Catatan: {unlocatedCount} warga dalam filter wilayah saat ini tidak memiliki koordinat GPS terakhir sehingga tidak tampil sebagai marker peta.
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="border-t border-white/60 bg-white/25 p-3">
        <Link
          href="/broadcast"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-primary-strong/30 bg-gradient-to-b from-primary/90 to-primary-strong/95 px-4 py-2 text-center text-xs font-semibold text-white shadow-[0_6px_18px_-4px_rgba(184,61,10,0.35),inset_1px_1.5px_1px_rgba(255,255,255,0.42)] backdrop-blur-md transition hover:-translate-y-px hover:brightness-105"
        >
          Targetkan Broadcast
        </Link>
      </div>
    </aside>
  );
}
