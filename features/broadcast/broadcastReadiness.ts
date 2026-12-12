import { OPERATIONAL_MAGMA_HAZARDS } from "@/lib/data/operatorDataset";
import { SIMULATED_POSKO } from "@/lib/data/poskoDataset";
import type {
  BroadcastCategory,
  DemoFaultMode,
  PoskoRecord,
} from "@/types/cuak";

export interface ClientTemplateReadiness {
  ready: boolean;
  missingFields: string[];
  message: string;
}

export function evaluateClientTemplateReadiness(params: {
  category: BroadcastCategory;
  faultMode?: DemoFaultMode;
  uniqueUsersInScope: number;
  allowedKabupatenIds: string[];
  kabupatenId: string;
  kecamatanId: string;
  poskoList?: PoskoRecord[];
}): ClientTemplateReadiness {
  const missingFields: string[] = [];
  const poskoSource = params.poskoList ?? SIMULATED_POSKO;
  const faultMode = params.faultMode ?? "normal";

  const isTelemetryFault =
    faultMode === "error" ||
    faultMode === "loading" ||
    faultMode === "empty";

  if (isTelemetryFault || params.uniqueUsersInScope === 0) {
    missingFields.push(
      "Data telemetri dan cakupan warga aktif pada wilayah terpilih belum tersedia."
    );
  }

  const magmaAvailable =
    faultMode !== "magma_down" &&
    faultMode !== "error" &&
    faultMode !== "loading";

  const scopedHazards = !magmaAvailable
    ? []
    : OPERATIONAL_MAGMA_HAZARDS.filter(
        (hazard) =>
          params.allowedKabupatenIds.includes(hazard.kabupatenId) &&
          (params.kabupatenId === "all" ||
            hazard.kabupatenId === params.kabupatenId)
      );

  const scopedPosko = poskoSource.filter(
    (posko) =>
      params.allowedKabupatenIds.includes(posko.kabupatenId) &&
      (params.kabupatenId === "all" ||
        posko.kabupatenId === params.kabupatenId) &&
      (params.kecamatanId === "all" || posko.kecamatanId === params.kecamatanId)
  );

  if (params.category === "hazard_info" && scopedHazards.length === 0) {
    missingFields.push(
      "Layer data bahaya MAGMA Indonesia pada wilayah ini tidak tersedia."
    );
  }

  if (params.category === "evacuation_instruction") {
    if (scopedHazards.length === 0) {
      missingFields.push(
        "Data bahaya MAGMA Indonesia belum tersedia untuk mendasari instruksi evakuasi."
      );
    }
    const hasVerifiedPoskoAndRoute = scopedPosko.some(
      (posko) =>
        posko.verificationStatus === "verified" &&
        posko.officialRouteVerified &&
        posko.officialRouteLabel !== null
    );
    if (!hasVerifiedPoskoAndRoute) {
      missingFields.push(
        "Data posko terverifikasi dan jalur evakuasi resmi terverifikasi belum tersedia untuk wilayah ini."
      );
    }
  }

  if (params.category === "post_change") {
    const hasVerifiedPosko = scopedPosko.some(
      (posko) => posko.verificationStatus === "verified"
    );
    if (!hasVerifiedPosko) {
      missingFields.push(
        "Belum ada posko terverifikasi untuk menerbitkan perubahan posko pada wilayah ini."
      );
    }
  }

  if (missingFields.length > 0) {
    return {
      ready: false,
      missingFields,
      message: `Draft AI untuk kategori ini diblokir karena data wajib belum lengkap: ${missingFields.join(" ")}`,
    };
  }

  return {
    ready: true,
    missingFields: [],
    message: "Data konteks siap untuk pembuatan draft AI.",
  };
}
