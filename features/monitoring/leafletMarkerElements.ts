import type { FamilyMemberRecord, MagmaHazardRecord } from "@/types/cuak";

const SVG_NS = "http://www.w3.org/2000/svg";

export function getHazardAlertColors(alertLevel: MagmaHazardRecord["alertLevel"]) {
  if (alertLevel === "awas") {
    return {
      fill: "rgba(185, 28, 28, 0.16)",
      stroke: "#b91c1c",
    };
  }
  if (alertLevel === "siaga") {
    return {
      fill: "rgba(236, 101, 43, 0.18)",
      stroke: "#b83d0a",
    };
  }
  return {
    fill: "rgba(180, 83, 9, 0.14)",
    stroke: "#b45309",
  };
}

export function createHazardMarkerElement(
  hazard: MagmaHazardRecord,
  selected: boolean
): HTMLElement {
  const { stroke } = getHazardAlertColors(hazard.alertLevel);

  const wrapper = document.createElement("div");
  wrapper.style.display = "inline-flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.alignItems = "center";
  wrapper.style.gap = "3px";
  wrapper.style.cursor = "pointer";
  wrapper.style.transform = "translate(-50%, -45%)";

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 22 20");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");

  const polygon = document.createElementNS(SVG_NS, "polygon");
  polygon.setAttribute("points", "11,1 1,19 21,19");
  polygon.setAttribute("fill", stroke);
  polygon.setAttribute("stroke", "#ffffff");
  polygon.setAttribute("stroke-width", "1.75");
  svg.appendChild(polygon);

  const label = document.createElement("span");
  label.textContent = hazard.title.split(" (")[0] ?? hazard.title;
  label.style.backgroundColor = "rgba(255, 255, 255, 0.95)";
  label.style.border = selected ? `2px solid ${stroke}` : "1px solid #e3e4e8";
  label.style.color = "#111a4a";
  label.style.fontSize = "11px";
  label.style.fontWeight = "700";
  label.style.lineHeight = "1.2";
  label.style.borderRadius = "6px";
  label.style.padding = "2px 6px";
  label.style.whiteSpace = "nowrap";
  label.style.boxShadow = "0 1px 3px rgba(17, 26, 74, 0.12)";

  wrapper.appendChild(svg);
  wrapper.appendChild(label);
  return wrapper;
}

export function createMemberMarkerElement(
  member: FamilyMemberRecord,
  selected: boolean
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.position = "relative";
  wrapper.style.width = "36px";
  wrapper.style.height = "36px";
  wrapper.style.display = "flex";
  wrapper.style.alignItems = "center";
  wrapper.style.justifyContent = "center";
  wrapper.style.cursor = "pointer";

  if (member.location.freshness === "stale") {
    const staleRing = document.createElement("span");
    staleRing.style.position = "absolute";
    staleRing.style.inset = "0";
    staleRing.style.borderRadius = "9999px";
    staleRing.style.border = "2px dashed #475569";
    wrapper.appendChild(staleRing);
  }

  if (selected) {
    const selectedRing = document.createElement("span");
    selectedRing.style.position = "absolute";
    selectedRing.style.inset = "2px";
    selectedRing.style.borderRadius = "9999px";
    selectedRing.style.border = "2.5px solid #111a4a";
    wrapper.appendChild(selectedRing);
  }

  const badge = document.createElement("span");
  badge.style.position = "relative";
  badge.style.width = "22px";
  badge.style.height = "22px";
  badge.style.borderRadius = "9999px";
  badge.style.border = "2px solid #ffffff";
  badge.style.display = "flex";
  badge.style.alignItems = "center";
  badge.style.justifyContent = "center";
  badge.style.fontSize = "11px";
  badge.style.fontWeight = "700";
  badge.style.color = "#ffffff";
  badge.style.boxShadow = "0 1px 3px rgba(17, 26, 74, 0.22)";

  if (member.safetyStatus === "sos") {
    badge.style.backgroundColor = "#b91c1c";
    badge.textContent = "!";
  } else if (member.safetyStatus === "safe") {
    badge.style.backgroundColor = "#167e6c";
    badge.textContent = "A";
  } else {
    badge.style.backgroundColor = "#b45309";
    badge.textContent = "?";
  }

  wrapper.appendChild(badge);
  return wrapper;
}
