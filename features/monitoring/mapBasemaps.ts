import {
  CARTO_MAX_ZOOM,
  CARTO_POSITRON_ATTRIBUTION,
  CARTO_POSITRON_URL,
} from "@/lib/geo/wmsConfig";

export type BasemapId = "carto" | "osm" | "hot" | "topo" | "satellite";

export interface BasemapConfig {
  id: BasemapId;
  label: string;
  url: string;
  subdomains?: string;
  maxZoom: number;
  attribution: string;
}

export const BASEMAP_OPTIONS: readonly BasemapConfig[] = [
  {
    id: "carto",
    label: "CARTO Positron",
    url: `${CARTO_POSITRON_URL}?v=2`,
    maxZoom: CARTO_MAX_ZOOM,
    attribution: CARTO_POSITRON_ATTRIBUTION,
  },
  {
    id: "osm",
    label: "OpenStreetMap",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  },
  {
    id: "hot",
    label: "Humanitarian",
    url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, Tiles style by <a href="https://www.hotosm.org/" target="_blank" rel="noopener noreferrer">HOT</a>',
  },
  {
    id: "topo",
    label: "OpenTopoMap",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 17,
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, SRTM | Style: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a>',
  },
  {
    id: "satellite",
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 18,
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> - Source: Esri, Maxar, Earthstar Geographics',
  },
];

export function getBasemapConfig(id: BasemapId): BasemapConfig {
  return (
    BASEMAP_OPTIONS.find((option) => option.id === id) ?? BASEMAP_OPTIONS[0]
  );
}
