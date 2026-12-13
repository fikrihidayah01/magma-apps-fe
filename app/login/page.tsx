import type { Metadata } from "next";
import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/LoginForm";
import { isBackendConfigured } from "@/lib/api/server";
import { isLocalhostHeaders } from "@/lib/auth/localhostGuard";
import { getOperatorSession } from "@/lib/auth/session";
import "./login-bg.css";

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
    <main className="min-h-screen bg-surface md:grid md:grid-cols-[minmax(380px,44%)_1fr] lg:grid-cols-[minmax(440px,43%)_1fr]">
      <section className="flex min-h-screen flex-col items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <Suspense
            fallback={
              <div className="rounded-xl border border-border bg-surface p-6 text-sm text-muted">
                Memuat formulir masuk operator...
              </div>
            }
          >
            <LoginContent searchParams={searchParams} />
          </Suspense>
          <p className="mt-6 text-center text-xs text-muted">
            Find My CUAK (Cek, Update, Amankan Keluarga). Bukan portal pendaftaran publik atau situs resmi instansi.
          </p>
        </div>
      </section>

      <aside
        aria-hidden="true"
        className="hidden p-3 md:block lg:p-4"
      >
        <div className="relative h-full min-h-[calc(100vh-2rem)] w-full overflow-hidden rounded-[28px] bg-obsidian shadow-[0_20px_50px_-20px_rgba(17,26,74,0.22)]">
          <div className="cuak-login-map-drift absolute -inset-8 will-change-transform">
            <Image
              src="/images/login-magma-map.svg"
              alt=""
              fill
              priority
              sizes="(min-width: 768px) 58vw, 100vw"
              className="object-cover object-center"
            />
          </div>
          <div className="absolute inset-0 bg-black/18" />
          <div className="cuak-login-vignette absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.03)_0%,rgba(6,8,14,0.42)_100%)]" />
        </div>
      </aside>
    </main>
  );
}
