import type { Metadata } from "next";
import { Suspense } from "react";
import { FamilyDetailView } from "@/features/families/FamilyDetailView";

export const metadata: Metadata = {
  title: "Detail Family Circle",
};

async function FamilyDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FamilyDetailView familyId={id} />;
}

export default function FamilyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="cuak-liquid-glass p-6 text-sm font-medium text-muted"
        >
          Memuat detail Family Circle...
        </div>
      }
    >
      <FamilyDetailContent params={params} />
    </Suspense>
  );
}
