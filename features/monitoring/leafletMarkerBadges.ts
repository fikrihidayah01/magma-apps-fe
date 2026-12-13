import L from "leaflet";
import type { MagmaAlertLevel, MagmaHazardType } from "@/types/cuak";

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

export function makeDomEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el.style, styles);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function resolveHazardGifSrc(
  type: MagmaHazardType,
  level: MagmaAlertLevel
): string {
  if (type === "volcano") {
    const file = level === "waspada" ? "volcano-yellow.gif" : `volcano-${level}.gif`;
    return `/images/markers/${file}`;
  }
  if (type === "earthquake") {
    return level === "awas"
      ? "/images/markers/earthquake-tsunami.gif"
      : "/images/markers/earthquake.gif";
  }
  if (type === "tsunami") {
    return "/images/markers/tsunami.gif";
  }
  return "/images/markers/landslide.gif";
}

/** Create an animated GIF marker wrapper with optional active selection ring. */
export function createGifPinBadge(
  src: string,
  size: number,
  isSelected: boolean
): HTMLDivElement {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.width = size;
  img.height = size;
  img.setAttribute("aria-hidden", "true");
  Object.assign(img.style, {
    width: `${size}px`,
    height: `${size}px`,
    objectFit: "contain",
    display: "block",
    filter: "drop-shadow(0 2px 5px rgba(17, 26, 74, 0.34))",
  });
  const pin = makeDomEl("div", {
    width: `${size + 4}px`,
    height: `${size + 4}px`,
    borderRadius: "9999px",
    backgroundColor: isSelected ? "rgba(255, 255, 255, 0.88)" : "transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: isSelected
      ? "0 0 0 2.5px #111a4a, 0 4px 10px rgba(17, 26, 74, 0.3)"
      : "none",
  });
  pin.appendChild(img);
  return pin;
}

export function createDistanceBadgeIcon(label: string): L.DivIcon {
  const badge = makeDomEl(
    "div",
    {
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
    },
    label
  );
  return L.divIcon({
    html: badge,
    className: "cuak-div-icon",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}
