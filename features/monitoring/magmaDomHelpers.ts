import L from "leaflet";
import { isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import { createGifPinBadge, getHazardPalette } from "@/features/monitoring/leafletDomHelpers";
import type { MagmaVolcanoItem } from "@/types/magma";

export {
  buildEarthquakePopup,
  createEarthquakeIcon,
  syncCheckedLocationGroup,
  syncEarthquakeGroup,
} from "./magmaExtraDomHelpers";

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el.style, styles);
  if (text !== undefined) el.textContent = text;
  return el;
}

const VOLCANO_GIF_BY_LEVEL: Record<MagmaVolcanoItem["alertLevel"], string> = {
  normal: "/images/markers/volcano-normal.gif",
  waspada: "/images/markers/volcano-waspada.gif",
  siaga: "/images/markers/volcano-siaga.gif",
  awas: "/images/markers/volcano-awas.gif",
};

function createPill(text: string, color: string, backgroundColor: string): HTMLSpanElement {
  return makeEl(
    "span",
    {
      display: "inline-block",
      fontSize: "10px",
      fontWeight: "700",
      color,
      backgroundColor,
      padding: "1px 6px",
      borderRadius: "9999px",
    },
    text
  );
}

function getVolcanoStatusTitle(level: MagmaVolcanoItem["statusLevel"]): string {
  switch (level) {
    case 4:
      return "Level IV (Awas)";
    case 3:
      return "Level III (Siaga)";
    case 2:
      return "Level II (Waspada)";
    case 1:
    default:
      return "Level I (Normal)";
  }
}

export function createRealVolcanoIcon(
  volcano: MagmaVolcanoItem,
  isSelected: boolean
): L.DivIcon {
  const palette = getHazardPalette(volcano.alertLevel);
  const elevated = volcano.statusLevel >= 3 || isSelected;
  const iconSize = elevated ? 38 : 30;
  const gifSrc = VOLCANO_GIF_BY_LEVEL[volcano.alertLevel] ?? VOLCANO_GIF_BY_LEVEL.normal;

  const root = makeEl("div", {
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2px",
    transform: `translate(-50%, -${Math.round(iconSize / 2)}px)`,
    pointerEvents: "auto",
  });

  const pin = createGifPinBadge(gifSrc, iconSize, isSelected);
  root.appendChild(pin);

  if (elevated) {
    const label = makeEl("div", {
      display: "inline-flex",
      alignItems: "center",
      gap: "3px",
      padding: "1px 5px",
      borderRadius: "5px",
      backgroundColor: "rgba(255, 255, 255, 0.96)",
      border: `1px solid ${isSelected ? "#111a4a" : "#e3e4e8"}`,
      boxShadow: "0 1px 3px rgba(17, 26, 74, 0.14)",
      whiteSpace: "nowrap",
    });
    label.appendChild(
      makeEl(
        "span",
        {
          fontSize: "9px",
          fontWeight: "700",
          color: palette.fg,
          backgroundColor: palette.soft,
          padding: "0 3px",
          borderRadius: "3px",
        },
        palette.badgeLabel
      )
    );
    label.appendChild(makeEl("span", { fontSize: "10px", fontWeight: "700", color: "#111a4a" }, volcano.name));
    root.appendChild(label);
  }

  return L.divIcon({
    html: root,
    className: "cuak-div-icon",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -16],
  });
}

export function buildRealVolcanoPopup(volcano: MagmaVolcanoItem): HTMLElement {
  const palette = getHazardPalette(volcano.alertLevel);
  const box = makeEl("div", { minWidth: "200px", maxWidth: "260px" });
  const badges = makeEl("div", { display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "6px" });
  badges.appendChild(createPill(getVolcanoStatusTitle(volcano.statusLevel), palette.fg, palette.soft));
  if (volcano.hasVona) {
    badges.appendChild(createPill("VONA Aktif", "#111a4a", "#f1f5f9"));
  }
  box.appendChild(badges);
  box.appendChild(makeEl("p", { margin: "0", fontSize: "13px", fontWeight: "700", color: "#111a4a" }, `G. ${volcano.name} (${volcano.code})`));
  box.appendChild(makeEl("p", { margin: "4px 0 0 0", fontSize: "12px", color: "#3b3e47" }, `${volcano.regency}, ${volcano.province} (${volcano.elevationMasl} mdpl)`));
  if (volcano.sinceDate) {
    box.appendChild(makeEl("p", { margin: "4px 0 0 0", fontSize: "11px", color: "#5b5f6a" }, `Status sejak ${volcano.sinceDate}${volcano.sinceTimezone ? ` (${volcano.sinceTimezone})` : ""}`));
  }
  box.appendChild(makeEl("p", { margin: "6px 0 0 0", fontSize: "11px", fontWeight: "600", color: "#b83d0a" }, "Lihat panel detail untuk laporan VAR/VEN terbaru."));
  return box;
}

export function syncRealVolcanoGroup(
  group: L.LayerGroup,
  volcanoes: readonly MagmaVolcanoItem[],
  selectedVolcanoCode: string | null,
  visible: boolean,
  onSelect: (code: string) => void
): void {
  group.clearLayers();
  if (!visible) return;
  for (const volcano of volcanoes) {
    if (!isValidCoordinatePair(volcano.latitude, volcano.longitude)) continue;
    const isSelected = volcano.code === selectedVolcanoCode;
    const tooltipEl = makeEl("span", {}, `G. ${volcano.name} (${getVolcanoStatusTitle(volcano.statusLevel)})`);
    L.marker([volcano.latitude, volcano.longitude], {
      icon: createRealVolcanoIcon(volcano, isSelected),
      zIndexOffset: isSelected ? 550 : volcano.statusLevel * 60,
    })
      .bindTooltip(tooltipEl)
      .bindPopup(buildRealVolcanoPopup(volcano))
      .on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        onSelect(volcano.code);
      })
      .addTo(group);
  }
}
