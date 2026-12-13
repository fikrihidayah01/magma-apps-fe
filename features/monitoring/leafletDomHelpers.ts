import L from "leaflet";
import { getScopedHazardAttribution } from "@/features/monitoring/regionBoundaryHelpers";
import { isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import {
  clusterMembersForZoom,
  type MemberCluster,
} from "@/lib/geo/memberCluster";
import type {
  FamilyMemberRecord,
  MagmaAlertLevel,
  MagmaHazardRecord,
  MagmaHazardType,
  RegionFilterState,
} from "@/types/cuak";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface HazardPalette {
  fg: string;
  soft: string;
  badgeLabel: string;
}

export function getHazardPalette(level: MagmaAlertLevel): HazardPalette {
  switch (level) {
    case "awas":
      return { fg: "#b91c1c", soft: "#fef2f2", badgeLabel: "AWAS" };
    case "siaga":
      return { fg: "#b83d0a", soft: "#fff4ee", badgeLabel: "SIAGA" };
    case "waspada":
      return { fg: "#b45309", soft: "#fffbeb", badgeLabel: "WASPADA" };
    case "normal":
    default:
      return { fg: "#167e6c", soft: "#ecfdf5", badgeLabel: "NORMAL" };
  }
}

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

function makeSvgNode(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function createHazardSvg(type: MagmaHazardType, color: string): SVGElement {
  const svg = makeSvgNode("svg", { viewBox: "0 0 24 24", width: "18", height: "18", "aria-hidden": "true" });
  if (type === "volcano") {
    svg.appendChild(makeSvgNode("path", { d: "M3 20L9.5 8H14.5L21 20H3Z", fill: color }));
    svg.appendChild(makeSvgNode("path", { d: "M10.5 6C10.5 4.6 11.7 3.5 13.2 3.5C14.3 3.5 15.2 4.1 15.6 5", fill: "none", stroke: color, "stroke-width": "1.8", "stroke-linecap": "round" }));
  } else if (type === "earthquake") {
    svg.appendChild(makeSvgNode("circle", { cx: "12", cy: "12", r: "8", fill: "none", stroke: color, "stroke-width": "2" }));
    svg.appendChild(makeSvgNode("path", { d: "M12 7L17 12L12 17L7 12Z", fill: color }));
  } else if (type === "tsunami") {
    svg.appendChild(makeSvgNode("path", { d: "M3 16C5.5 16 6.5 12 10 12C12 12 13 13.5 13 15C13 16.5 11.8 17.5 10.5 17.5H20M4 19.5H20M9 8.5C11.5 5.5 16.5 5.5 19 9", fill: "none", stroke: color, "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }));
  } else {
    svg.appendChild(makeSvgNode("path", { d: "M4 19L12 5L20 19H4Z", fill: "none", stroke: color, "stroke-width": "2", "stroke-linejoin": "round" }));
    svg.appendChild(makeSvgNode("path", { d: "M12 10V14M12 16.5V17", stroke: color, "stroke-width": "2", "stroke-linecap": "round" }));
  }
  return svg;
}

export function createTooltipElement(text: string): HTMLSpanElement {
  return makeEl("span", {}, text);
}

export function createHazardMarkerIcon(hazard: MagmaHazardRecord, isSelected: boolean): L.DivIcon {
  const palette = getHazardPalette(hazard.alertLevel);
  const shortName = hazard.title.split(" (")[0];
  const root = makeEl("div", {
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "3px",
    transform: "translate(-50%, -17px)",
    pointerEvents: "auto",
  });
  const pin = makeEl("div", {
    width: "34px",
    height: "34px",
    borderRadius: "9999px",
    backgroundColor: "#ffffff",
    border: `2.5px solid ${palette.fg}`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: isSelected
      ? "0 0 0 3px #111a4a, 0 3px 8px rgba(17, 26, 74, 0.28)"
      : "0 2px 6px rgba(17, 26, 74, 0.2)",
  });
  pin.appendChild(createHazardSvg(hazard.type, palette.fg));

  const labelPill = makeEl("div", {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "1px 6px",
    borderRadius: "6px",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    border: `1px solid ${isSelected ? "#111a4a" : "#e3e4e8"}`,
    boxShadow: "0 1px 3px rgba(17, 26, 74, 0.12)",
    whiteSpace: "nowrap",
  });
  labelPill.appendChild(
    makeEl("span", { fontSize: "9px", fontWeight: "700", color: palette.fg, backgroundColor: palette.soft, padding: "0 4px", borderRadius: "4px" }, palette.badgeLabel)
  );
  labelPill.appendChild(makeEl("span", { fontSize: "11px", fontWeight: "700", color: "#111a4a" }, shortName));
  root.appendChild(pin);
  root.appendChild(labelPill);

  return L.divIcon({ html: root, className: "cuak-div-icon", iconSize: [0, 0], iconAnchor: [0, 0], popupAnchor: [0, -20] });
}

function createMemberPersonSvg(fill: string): SVGElement {
  const svg = makeSvgNode("svg", {
    viewBox: "0 0 24 24",
    width: "28",
    height: "28",
    "aria-hidden": "true",
    style: "filter: drop-shadow(0 2px 4px rgba(17, 26, 74, 0.28));",
  });
  svg.appendChild(makeSvgNode("circle", { cx: "12", cy: "4.6", r: "2.4", fill, stroke: "#ffffff", "stroke-width": "2.2", "paint-order": "stroke" }));
  svg.appendChild(makeSvgNode("path", { d: "M9 8.4C7 8.4 5.8 9.8 5.8 11.6V14.8C5.8 15.5 6.3 16 7 16C7.7 16 8.2 15.5 8.2 14.8V11.8H8.8V20.6C8.8 21.4 9.4 22 10.2 22C11 22 11.6 21.4 11.6 20.6V15.6H12.4V20.6C12.4 21.4 13 22 13.8 22C14.6 22 15.2 21.4 15.2 20.6V11.8H15.8V14.8C15.8 15.5 16.3 16 17 16C17.7 16 18.2 15.5 18.2 14.8V11.6C18.2 9.8 17 8.4 15 8.4H9Z", fill, stroke: "#ffffff", "stroke-width": "2.2", "stroke-linejoin": "round", "paint-order": "stroke" }));
  return svg;
}

export function createMemberMarkerIcon(member: FamilyMemberRecord, isSelected: boolean): L.DivIcon {
  const fill = member.safetyStatus === "sos" ? "#b91c1c" : member.safetyStatus === "safe" ? "#167e6c" : "#b45309";
  const glyph = member.safetyStatus === "sos" ? "!" : member.safetyStatus === "safe" ? "A" : "?";
  const root = makeEl("div", { position: "relative", width: "38px", height: "38px", display: "flex", alignItems: "center", justifyContent: "center" });

  if (member.location.freshness === "stale") {
    root.appendChild(makeEl("span", { position: "absolute", inset: "0px", borderRadius: "9999px", border: "2px dashed #475569" }));
  }
  if (isSelected) {
    root.appendChild(makeEl("span", { position: "absolute", inset: "2px", borderRadius: "9999px", border: "2.5px solid #111a4a" }));
  }
  root.appendChild(createMemberPersonSvg(fill));
  root.appendChild(
    makeEl(
      "span",
      {
        position: "absolute",
        top: "1px",
        right: "1px",
        width: "13px",
        height: "13px",
        borderRadius: "9999px",
        backgroundColor: "#ffffff",
        border: `1.5px solid ${fill}`,
        color: fill,
        fontSize: "9px",
        fontWeight: "800",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        lineHeight: "1",
      },
      glyph
    )
  );

  return L.divIcon({ html: root, className: "cuak-div-icon", iconSize: [38, 38], iconAnchor: [19, 19], popupAnchor: [0, -19] });
}

export function createClusterMarkerIcon(cluster: MemberCluster): L.DivIcon {
  const borderColor =
    cluster.dominantStatus === "sos" ? "#b91c1c" : cluster.dominantStatus === "unconfirmed" ? "#b45309" : "#167e6c";
  const root = makeEl("div", {
    display: "inline-flex", flexDirection: "column", alignItems: "center",
    gap: "2px", transform: "translate(-50%, -20px)", pointerEvents: "auto",
  });
  const circle = makeEl("div", {
    minWidth: "36px", height: "36px", padding: "0 8px", borderRadius: "9999px",
    backgroundColor: "#111a4a", border: `3px solid ${borderColor}`, color: "#ffffff",
    fontSize: "12px", fontWeight: "700", display: "flex", alignItems: "center",
    justifyContent: "center", boxShadow: "0 2px 8px rgba(17, 26, 74, 0.28)",
  }, `${cluster.totalCount}`);
  const label = makeEl("div", {
    padding: "1px 6px", borderRadius: "5px", backgroundColor: "rgba(255, 255, 255, 0.96)",
    border: "1px solid #e3e4e8", color: "#111a4a", fontSize: "10px", fontWeight: "700", whiteSpace: "nowrap",
  }, cluster.label);
  root.appendChild(circle);
  root.appendChild(label);
  return L.divIcon({ html: root, className: "cuak-div-icon", iconSize: [0, 0], iconAnchor: [0, 0], popupAnchor: [0, -22] });
}

export function createDistanceBadgeIcon(label: string): L.DivIcon {
  const badge = makeEl("div", {
    display: "inline-block",
    transform: "translate(-50%, -50%)",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    border: "1.5px solid #111a4a",
    borderRadius: "9999px",
    padding: "2px 8px",
    fontSize: "11px",
    fontWeight: "700",
    color: "#111a4a",
    whiteSpace: "nowrap",
    boxShadow: "0 2px 6px rgba(17, 26, 74, 0.16)",
    pointerEvents: "none",
  }, label);
  return L.divIcon({ html: badge, className: "cuak-div-icon", iconSize: [0, 0], iconAnchor: [0, 0] });
}

function createPopupPill(text: string, color: string, backgroundColor: string) {
  return makeEl("span", { display: "inline-block", fontSize: "10px", fontWeight: "700", color, backgroundColor, padding: "1px 6px", borderRadius: "9999px" }, text);
}

export function buildHazardPopupNode(hazard: MagmaHazardRecord): HTMLElement {
  const palette = getHazardPalette(hazard.alertLevel);
  const attr = getScopedHazardAttribution(hazard);
  const box = makeEl("div", { minWidth: "200px", maxWidth: "260px" });
  const badges = makeEl("div", { display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "6px" });
  badges.appendChild(createPopupPill(palette.badgeLabel, palette.fg, palette.soft));
  badges.appendChild(
    createPopupPill(
      attr.badgeText,
      attr.isNonOfficial ? "#475569" : "#111a4a",
      attr.isNonOfficial ? "#f1f5f9" : "#fff4ee"
    )
  );

  box.appendChild(badges);
  box.appendChild(makeEl("p", { margin: "0", fontSize: "13px", fontWeight: "700", color: "#111a4a" }, hazard.title));
  box.appendChild(makeEl("p", { margin: "6px 0 0 0", fontSize: "12px", color: "#3b3e47" }, hazard.summary));
  box.appendChild(makeEl("p", { margin: "6px 0 0 0", fontSize: "11px", color: "#5b5f6a" }, `${hazard.sourceLabel} | ${formatTimeWib(hazard.updatedAt)}`));
  return box;
}

export function buildMemberPopupNode(member: FamilyMemberRecord): HTMLElement {
  const box = makeEl("div", { minWidth: "200px", maxWidth: "260px" });
  const badges = makeEl("div", { display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "6px" });

  if (member.safetyStatus === "sos") badges.appendChild(createPopupPill("! SOS Aktif", "#b91c1c", "#fef2f2"));
  else if (member.safetyStatus === "safe") badges.appendChild(createPopupPill("A Aman", "#167e6c", "#ecfdf5"));
  else badges.appendChild(createPopupPill("? Belum Konfirmasi", "#b45309", "#fffbeb"));

  if (member.location.freshness === "stale") badges.appendChild(createPopupPill("Lokasi Basi (>30m)", "#475569", "#f1f5f9"));

  box.appendChild(badges);
  box.appendChild(makeEl("p", { margin: "0", fontSize: "13px", fontWeight: "700", color: "#111a4a" }, member.displayName));
  box.appendChild(makeEl("p", { margin: "4px 0 0 0", fontSize: "12px", color: "#3b3e47" }, member.location.locationLabel));
  box.appendChild(makeEl("p", { margin: "4px 0 0 0", fontSize: "11px", color: "#5b5f6a" }, `Update GPS: ${formatTimeWib(member.location.recordedAt)}`));
  return box;
}

export function syncHazardGroup(
  group: L.LayerGroup,
  hazards: readonly MagmaHazardRecord[],
  selectedHazardId: string | null,
  visible: boolean,
  onSelect: (id: string) => void
): void {
  group.clearLayers();
  if (!visible) return;
  for (const hazard of hazards) {
    if (!isValidCoordinatePair(hazard.latitude, hazard.longitude)) continue;
    const isSelected = hazard.id === selectedHazardId;
    const palette = getHazardPalette(hazard.alertLevel);
    if (hazard.recommendedRadiusKm !== null && hazard.recommendedRadiusKm > 0) {
      const attr = getScopedHazardAttribution(hazard);
      const tip = attr.isNonOfficial ? `${attr.badgeText} (bukan zona resmi MAGMA)` : `${attr.badgeText}: radius referensi ${hazard.recommendedRadiusKm} km`;
      L.circle([hazard.latitude, hazard.longitude], {
        radius: hazard.recommendedRadiusKm * 1000,
        color: palette.fg,
        fillColor: palette.fg,
        fillOpacity: isSelected ? 0.2 : 0.12,
        weight: isSelected ? 2.5 : 1.5,
      })
        .bindTooltip(createTooltipElement(tip))
        .on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onSelect(hazard.id);
        })
        .addTo(group);
    }
    L.marker([hazard.latitude, hazard.longitude], {
      icon: createHazardMarkerIcon(hazard, isSelected),
      zIndexOffset: isSelected ? 500 : 300,
    })
      .bindPopup(buildHazardPopupNode(hazard))
      .on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        onSelect(hazard.id);
      })
      .addTo(group);
  }
}

export function syncMemberGroup(
  group: L.LayerGroup,
  members: readonly FamilyMemberRecord[],
  selectedMemberId: string | null,
  visible: boolean,
  zoomLevel: number,
  onSelect: (id: string) => void,
  onSelectCluster?: (cluster: MemberCluster) => void
): void {
  group.clearLayers();
  if (!visible) return;

  const { clusters, individuals } = clusterMembersForZoom(members, zoomLevel);

  for (const cluster of clusters) {
    const tooltipText = `${cluster.label}: ${cluster.totalCount} warga (SOS ${cluster.sosCount}, Belum Konfirmasi ${cluster.unconfirmedCount}, Aman ${cluster.safeCount}). Klik untuk perbesar.`;
    L.marker([cluster.latitude, cluster.longitude], {
      icon: createClusterMarkerIcon(cluster),
      zIndexOffset: 450,
    })
      .bindTooltip(createTooltipElement(tooltipText))
      .on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        onSelectCluster?.(cluster);
      })
      .addTo(group);
  }

  for (const member of individuals) {
    if (member.location.freshness === "unavailable" || !isValidCoordinatePair(member.location.latitude, member.location.longitude)) {
      continue;
    }
    const isSelected = member.id === selectedMemberId;
    L.marker([member.location.latitude as number, member.location.longitude as number], {
      icon: createMemberMarkerIcon(member, isSelected),
      zIndexOffset: isSelected ? 600 : 400,
    })
      .bindPopup(buildMemberPopupNode(member))
      .on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        onSelect(member.id);
      })
      .addTo(group);
  }
}

export function syncSelectionGroup(group: L.LayerGroup, filter: RegionFilterState): void {
  group.clearLayers();
  if (
    !filter.useRadiusFilter ||
    filter.radiusCenterLat === null ||
    filter.radiusCenterLng === null ||
    !isValidCoordinatePair(filter.radiusCenterLat, filter.radiusCenterLng)
  ) {
    return;
  }
  L.circle([filter.radiusCenterLat, filter.radiusCenterLng], {
    radius: filter.radiusKm * 1000,
    color: "#111a4a",
    weight: 2,
    dashArray: "6 4",
    fillColor: "#111a4a",
    fillOpacity: 0.08,
    interactive: false,
  }).addTo(group);

  L.circleMarker([filter.radiusCenterLat, filter.radiusCenterLng], {
    radius: 4,
    color: "#111a4a",
    fillColor: "#111a4a",
    fillOpacity: 1,
    weight: 1,
    interactive: false,
  }).addTo(group);
}

export function syncDistanceGroup(
  group: L.LayerGroup,
  line: { fromLat: number; fromLng: number; toLat: number; toLng: number; label: string } | null
): void {
  group.clearLayers();
  if (!line || !isValidCoordinatePair(line.fromLat, line.fromLng) || !isValidCoordinatePair(line.toLat, line.toLng)) {
    return;
  }
  L.polyline([[line.fromLat, line.fromLng], [line.toLat, line.toLng]], {
    color: "#111a4a",
    weight: 2.5,
    dashArray: "6 5",
    opacity: 0.9,
    interactive: false,
  }).addTo(group);

  L.marker([(line.fromLat + line.toLat) / 2, (line.fromLng + line.toLng) / 2], {
    icon: createDistanceBadgeIcon(line.label),
    interactive: false,
    zIndexOffset: 700,
  }).addTo(group);
}
