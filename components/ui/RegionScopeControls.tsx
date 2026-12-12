"use client";

import { Select, type SelectOption } from "@/components/ui/Select";
import { useConsole } from "@/features/console/ConsoleContext";

interface RegionScopeControlsProps {
  idPrefix: string;
  variant?: "default" | "glass";
  layout?: "row" | "stacked";
  showLabels?: boolean;
  showRadiusBadge?: boolean;
  className?: string;
  onChange?: () => void;
}

export function RegionScopeControls({
  idPrefix,
  variant = "glass",
  layout = "row",
  showLabels = false,
  showRadiusBadge = false,
  className,
  onChange,
}: RegionScopeControlsProps) {
  const { allowedRegions, filter, setKabupatenId, setKecamatanId } =
    useConsole();

  const selectedKabupaten = allowedRegions.find(
    (region) => region.id === filter.kabupatenId
  );

  const kabupatenOptions: SelectOption[] = [
    { value: "all", label: "Semua Wilayah Izin" },
    ...allowedRegions.map((kab) => ({ value: kab.id, label: kab.name })),
  ];

  const kecamatanOptions: SelectOption[] = [
    { value: "all", label: "Semua Kecamatan" },
    ...(selectedKabupaten?.kecamatan.map((kec) => ({
      value: kec.id,
      label: kec.name,
    })) ?? []),
  ];

  const kabId = `${idPrefix}-kabupaten`;
  const kecId = `${idPrefix}-kecamatan`;
  const isStacked = layout === "stacked";

  return (
    <div
      className={
        isStacked
          ? `grid grid-cols-1 gap-2.5 ${className ?? ""}`
          : `flex flex-wrap items-end gap-2.5 ${className ?? ""}`
      }
    >
      <div className={isStacked ? "w-full" : "w-full sm:w-48"}>
        <label
          htmlFor={kabId}
          className={
            showLabels
              ? "mb-1 block text-xs font-semibold text-navy"
              : "sr-only"
          }
        >
          Wilayah (Kabupaten/Kota)
        </label>
        <Select
          id={kabId}
          value={filter.kabupatenId}
          options={kabupatenOptions}
          onChange={(value) => {
            setKabupatenId(value);
            onChange?.();
          }}
          variant={variant}
          ariaLabel="Filter Kabupaten atau Kota"
          className="w-full"
        />
      </div>

      <div className={isStacked ? "w-full" : "w-full sm:w-48"}>
        <label
          htmlFor={kecId}
          className={
            showLabels ? "mb-1 block text-xs font-semibold text-navy" : "sr-only"
          }
        >
          Kecamatan
        </label>
        <Select
          id={kecId}
          value={filter.kecamatanId}
          options={kecamatanOptions}
          disabled={!selectedKabupaten}
          onChange={(value) => {
            setKecamatanId(value);
            onChange?.();
          }}
          variant={variant}
          ariaLabel="Filter Kecamatan"
          className="w-full"
        />
      </div>

      {showRadiusBadge && filter.useRadiusFilter ? (
        <span className="inline-flex min-h-11 items-center rounded-xl border border-primary-strong/25 bg-primary-soft px-3 font-mono text-xs font-semibold whitespace-nowrap text-primary-strong">
          Radius {filter.radiusKm} km
        </span>
      ) : null}
    </div>
  );
}
