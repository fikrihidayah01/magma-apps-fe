import type { VsiWmsLayerSpec } from "@/types/cuak";

export const VSI_WMS_ENDPOINT =
  "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms";

export const ALLOWED_VSI_WORKSPACES = ["pmbgi", "stakeholder_pvmbg"] as const;

export const VSI_WMS_ATTRIBUTION =
  "Badan Geologi / PVMBG ESDM (WMS Langsung)";

export const CARTO_POSITRON_URL = "/api/maps/carto/{z}/{x}/{y}{r}.png";

export const CARTO_POSITRON_SUBDOMAINS = ["a", "b", "c", "d"] as const;

export const CARTO_POSITRON_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>';

export const CARTO_MIN_ZOOM = 4;
export const CARTO_MAX_ZOOM = 19;
export const DEFAULT_MAP_CENTER: readonly [number, number] = [-2.5, 118.0];
export const DEFAULT_MAP_ZOOM = 5;

const WORKSPACE_QUALIFIED_LAYER_REGEX = /^[a-z0-9_]+:[a-z0-9_]+$/i;

// Verified public VSI WMS layers only. Landslide (gerakan tanah) WMS layer names are
// not publicly verified on ALLOWED_VSI_WORKSPACES, so landslide coverage is served
// via backend /operator/hazard-layers (ground-movements) and my-location exposure.
export const VSI_WMS_CATALOG: readonly VsiWmsLayerSpec[] = [
  {
    id: "pmbgi:krb_tsunami_indonesia",
    workspace: "pmbgi",
    layerName: "krb_tsunami_indonesia",
    qualifiedName: "pmbgi:krb_tsunami_indonesia",
    label: "KRB Tsunami Indonesia (VSI / Badan Geologi)",
    hazardCategory: "tsunami",
    defaultEnabled: true,
    attribution: VSI_WMS_ATTRIBUTION,
  },
  {
    id: "stakeholder_pvmbg:Jabar_Zonasi",
    workspace: "stakeholder_pvmbg",
    layerName: "Jabar_Zonasi",
    qualifiedName: "stakeholder_pvmbg:Jabar_Zonasi",
    label: "Zonasi Bahaya Jawa Barat (PVMBG / VSI)",
    hazardCategory: "volcano",
    defaultEnabled: false,
    attribution: VSI_WMS_ATTRIBUTION,
  },
];

export interface VsiWmsTileOptions {
  layers: string;
  format: "image/png";
  transparent: true;
  version: "1.1.1";
  tiled: true;
  srs: "EPSG:3857";
  attribution: string;
}

export function isValidWorkspaceQualifiedLayer(layerName: string): boolean {
  if (typeof layerName !== "string") {
    return false;
  }
  const trimmed = layerName.trim();
  if (trimmed !== layerName || !WORKSPACE_QUALIFIED_LAYER_REGEX.test(trimmed)) {
    return false;
  }
  const colonIndex = trimmed.indexOf(":");
  if (colonIndex <= 0 || colonIndex === trimmed.length - 1) {
    return false;
  }
  const workspace = trimmed.slice(0, colonIndex);
  const layer = trimmed.slice(colonIndex + 1);
  if (!workspace || !layer) {
    return false;
  }
  return (ALLOWED_VSI_WORKSPACES as readonly string[]).includes(workspace);
}

export function getVsiWmsLayerSpec(layerId: string): VsiWmsLayerSpec | null {
  if (!isValidWorkspaceQualifiedLayer(layerId)) {
    return null;
  }
  return (
    VSI_WMS_CATALOG.find(
      (spec) => spec.id === layerId || spec.qualifiedName === layerId
    ) ?? null
  );
}

export function buildVsiWmsTileOptions(layerId: string): VsiWmsTileOptions {
  if (!isValidWorkspaceQualifiedLayer(layerId)) {
    throw new Error(
      `Invalid VSI WMS layer name "${layerId}": must be workspace-qualified with an allowed workspace.`
    );
  }
  const spec = getVsiWmsLayerSpec(layerId);
  if (!spec) {
    throw new Error(
      `Unrecognized VSI WMS layer "${layerId}": layer is not in the verified VSI_WMS_CATALOG.`
    );
  }
  return {
    layers: spec.qualifiedName,
    format: "image/png",
    transparent: true,
    version: "1.1.1",
    tiled: true,
    srs: "EPSG:3857",
    attribution: spec.attribution,
  };
}
