import L from "leaflet";
import { createGifPinBadge } from "@/features/monitoring/leafletDomHelpers";
import { formatDistanceKm, isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import type {
  CheckedMapLocation,
  MagmaEarthquakeItem,
  NearestEarthquakeResult,
  NearestVolcanoResult,
} from "@/types/magma";

const SVG_NS = "http://www.w3.org/2000/svg";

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

function createPinSvg(): SVGElement {
  const svg = makeSvgNode("svg", {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    "aria-hidden": "true",
  });
  svg.appendChild(
    makeSvgNode("path", {
      d: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Z",
      fill: "#111a4a",
      stroke: "#ffffff",
      "stroke-width": "1.5",
    })
  );
  svg.appendChild(makeSvgNode("circle", { cx: "12", cy: "9", r: "2.8", fill: "#ffffff" }));
  return svg;
}

export function createEarthquakeIcon(eq: MagmaEarthquakeItem, isSelected: boolean): L.DivIcon {
  const color = eq.tsunamiPotential ? "#b91c1c" : eq.magnitude >= 5.5 ? "#b83d0a" : "#111a4a";
  const soft = eq.tsunamiPotential ? "#fef2f2" : "#f1f5f9";
  const iconSize = eq.tsunamiPotential || isSelected ? 38 : 34;
  const gifSrc = eq.tsunamiPotential
    ? "/images/markers/earthquake-tsunami.gif"
    : "/images/markers/earthquake.gif";
  const root = makeEl("div", {
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2px",
    transform: `translate(-50%, -${Math.round(iconSize / 2)}px)`,
    pointerEvents: "auto",
  });

  root.appendChild(createGifPinBadge(gifSrc, iconSize, isSelected));

  const magPill = makeEl("div", {
    display: "inline-flex",
    alignItems: "center",
    gap: "3px",
    padding: "1px 5px",
    borderRadius: "5px",
    backgroundColor: soft,
    border: `1px solid ${color}`,
    whiteSpace: "nowrap",
  });
  magPill.appendChild(
    makeEl("span", { fontSize: "10px", fontWeight: "700", color }, `M${eq.magnitude.toFixed(1)}`)
  );
  if (eq.tsunamiPotential) {
    magPill.appendChild(makeEl("span", { fontSize: "9px", fontWeight: "700", color: "#b91c1c" }, "TSUNAMI"));
  }
  root.appendChild(magPill);

  return L.divIcon({
    html: root,
    className: "cuak-div-icon",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -16],
  });
}

export function buildEarthquakePopup(eq: MagmaEarthquakeItem): HTMLElement {
  const box = makeEl("div", { minWidth: "210px", maxWidth: "270px" });
  const badges = makeEl("div", { display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "6px" });
  badges.appendChild(createPill(`M${eq.magnitude.toFixed(1)} | Kedalaman ${eq.depthKm} km`, "#111a4a", "#f1f5f9"));
  badges.appendChild(
    createPill(
      eq.tsunamiPotential ? "Berpotensi Tsunami" : "Tidak Berpotensi Tsunami",
      eq.tsunamiPotential ? "#b91c1c" : "#167e6c",
      eq.tsunamiPotential ? "#fef2f2" : "#ecfdf5"
    )
  );
  box.appendChild(badges);
  box.appendChild(makeEl("p", { margin: "0", fontSize: "12.5px", fontWeight: "700", color: "#111a4a" }, eq.locationLabel || eq.title));
  box.appendChild(
    makeEl(
      "p",
      { margin: "4px 0 0 0", fontSize: "11px", color: "#5b5f6a" },
      `${eq.localDatetime} ${eq.timeZone}${eq.intensityMmi ? ` | ${eq.intensityMmi}` : ""}`
    )
  );
  if (eq.recommendationText) {
    const snippet = eq.recommendationText.length > 160 ? `${eq.recommendationText.slice(0, 157)}...` : eq.recommendationText;
    box.appendChild(makeEl("p", { margin: "6px 0 0 0", fontSize: "11.5px", color: "#3b3e47" }, snippet));
  }
  return box;
}

export function syncEarthquakeGroup(
  group: L.LayerGroup,
  earthquakes: readonly MagmaEarthquakeItem[],
  selectedEarthquakeId: string | null,
  visible: boolean,
  onSelect: (id: string) => void
): void {
  group.clearLayers();
  if (!visible) return;
  for (const eq of earthquakes) {
    if (!isValidCoordinatePair(eq.latitude, eq.longitude)) continue;
    const isSelected = eq.id === selectedEarthquakeId;
    const tooltipEl = makeEl(
      "span",
      {},
      `Gempa M${eq.magnitude.toFixed(1)} (${eq.depthKm} km)${eq.tsunamiPotential ? " - Potensi Tsunami" : ""}`
    );
    L.marker([eq.latitude, eq.longitude], {
      icon: createEarthquakeIcon(eq, isSelected),
      zIndexOffset: isSelected ? 580 : eq.tsunamiPotential ? 420 : 280,
    })
      .bindTooltip(tooltipEl)
      .bindPopup(buildEarthquakePopup(eq))
      .on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        onSelect(eq.id);
      })
      .addTo(group);
  }
}

export function syncCheckedLocationGroup(
  group: L.LayerGroup,
  checkedLocation: CheckedMapLocation | null,
  nearestVolcano: NearestVolcanoResult | null,
  nearestEarthquake: NearestEarthquakeResult | null
): void {
  group.clearLayers();
  if (!checkedLocation || !isValidCoordinatePair(checkedLocation.lat, checkedLocation.lng)) return;

  const pinRoot = makeEl("div", {
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    transform: "translate(-50%, -26px)",
    pointerEvents: "auto",
  });
  const pinBadge = makeEl("div", {
    width: "28px",
    height: "28px",
    borderRadius: "9999px",
    backgroundColor: "#ffffff",
    border: "2.5px solid #111a4a",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 8px rgba(17, 26, 74, 0.28)",
  });
  pinBadge.appendChild(createPinSvg());
  pinRoot.appendChild(pinBadge);

  const popupNode = makeEl("div", { minWidth: "190px" });
  popupNode.appendChild(makeEl("p", { margin: "0", fontSize: "12px", fontWeight: "700", color: "#111a4a" }, checkedLocation.label || "Titik Cek Lokasi"));
  popupNode.appendChild(makeEl("p", { margin: "3px 0 0 0", fontSize: "11px", color: "#3b3e47" }, `${checkedLocation.lat.toFixed(4)}, ${checkedLocation.lng.toFixed(4)}`));
  if (nearestVolcano) {
    popupNode.appendChild(
      makeEl(
        "p",
        { margin: "5px 0 0 0", fontSize: "11px", fontWeight: "600", color: "#b83d0a" },
        `G. ${nearestVolcano.volcano.name}: ${formatDistanceKm(nearestVolcano.distanceKm)}`
      )
    );
  }
  if (nearestEarthquake) {
    popupNode.appendChild(
      makeEl(
        "p",
        { margin: "3px 0 0 0", fontSize: "11px", fontWeight: "600", color: "#111a4a" },
        `Gempa M${nearestEarthquake.earthquake.magnitude.toFixed(1)}: ${formatDistanceKm(nearestEarthquake.distanceKm)}`
      )
    );
  }

  L.marker([checkedLocation.lat, checkedLocation.lng], {
    icon: L.divIcon({ html: pinRoot, className: "cuak-div-icon", iconSize: [0, 0], iconAnchor: [0, 0], popupAnchor: [0, -24] }),
    zIndexOffset: 800,
  })
    .bindPopup(popupNode)
    .on("click", (event) => {
      L.DomEvent.stopPropagation(event);
    })
    .addTo(group);

  if (nearestVolcano && isValidCoordinatePair(nearestVolcano.volcano.latitude, nearestVolcano.volcano.longitude)) {
    const v = nearestVolcano.volcano;
    L.polyline([[checkedLocation.lat, checkedLocation.lng], [v.latitude, v.longitude]], {
      color: "#b83d0a",
      weight: 2,
      dashArray: "5 5",
      opacity: 0.85,
      interactive: false,
    })
      .bindTooltip(`Jarak ke G. ${v.name}: ${formatDistanceKm(nearestVolcano.distanceKm)}`, { sticky: true })
      .addTo(group);
  }

  if (nearestEarthquake && isValidCoordinatePair(nearestEarthquake.earthquake.latitude, nearestEarthquake.earthquake.longitude)) {
    const eq = nearestEarthquake.earthquake;
    L.polyline([[checkedLocation.lat, checkedLocation.lng], [eq.latitude, eq.longitude]], {
      color: "#111a4a",
      weight: 2,
      dashArray: "4 6",
      opacity: 0.75,
      interactive: false,
    })
      .bindTooltip(`Jarak ke Gempa M${eq.magnitude.toFixed(1)}: ${formatDistanceKm(nearestEarthquake.distanceKm)}`, { sticky: true })
      .addTo(group);
  }
}
