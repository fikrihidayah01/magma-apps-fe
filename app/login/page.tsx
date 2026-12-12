import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/LoginForm";
import { isBackendConfigured } from "@/lib/api/server";
import { isLocalhostHeaders } from "@/lib/auth/localhostGuard";
import { getOperatorSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Masuk Operator",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const session = await getOperatorSession();
  if (session && session.role === "operator") {
    redirect("/dashboard");
  }

  const [resolvedParams, headerStore] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const sessionExpired = resolvedParams.reason === "expired";
  const isLiveBackend = isBackendConfigured();
  const allowLocalhostAutoLogin =
    !isLiveBackend && isLocalhostHeaders(headerStore);

  return (
    <LoginForm
      sessionExpired={sessionExpired}
      allowLocalhostAutoLogin={allowLocalhostAutoLogin}
      isLiveBackend={isLiveBackend}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[radial-gradient(circle_at_top_left,_rgba(236,101,43,0.12),_transparent_42%),radial-gradient(circle_at_bottom_right,_rgba(17,26,74,0.08),_transparent_45%),linear-gradient(180deg,#f8f9fc_0%,#eef2f8_100%)] px-4 py-10">
      <div className="w-full max-w-md">
        <Suspense
          fallback={
            <div className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
              Memuat formulir masuk operator...
            </div>
          }
        >
          <LoginContent searchParams={searchParams} />
        </Suspense>
        <p className="mt-4 text-center text-xs text-muted">
          Find My CUAK (Cek, Update, Amankan Keluarga). Bukan portal pendaftaran publik atau situs resmi instansi.
        </p>
      </div>
    </main>
  );
}
