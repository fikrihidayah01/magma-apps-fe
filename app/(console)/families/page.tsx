import type { Metadata } from "next";
import { Suspense } from "react";
import { FamiliesView } from "@/features/families/FamiliesView";

export const metadata: Metadata = {
  title: "Family Circle",
};

async function FamiliesContent({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const resolved = await searchParams;
  const status =
    resolved.status === "sos" ||
    resolved.status === "unconfirmed" ||
    resolved.status === "safe" ||
    resolved.status === "stale"
      ? resolved.status
      : "all";

  return <FamiliesView initialStatus={status} />;
}

export default function FamiliesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="cuak-liquid-glass p-6 text-sm font-medium text-muted"
        >
          Memuat daftar Family Circle...
        </div>
      }
    >
      <FamiliesContent searchParams={searchParams} />
    </Suspense>
  );
}
