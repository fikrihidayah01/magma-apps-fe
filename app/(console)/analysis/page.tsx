import type { Metadata } from "next";
import { AnalysisView } from "@/features/analysis/AnalysisView";

export const metadata: Metadata = {
  title: "Analisis AI & Evakuasi",
};

export default function AnalysisPage() {
  return <AnalysisView />;
}
