import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ConsoleShell } from "@/components/layout/ConsoleShell";
import { ConsoleProvider } from "@/features/console/ConsoleContext";
import { isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";

async function AuthenticatedConsoleGate({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getOperatorSession();
  if (!session) {
    if (isBackendConfigured()) {
      const liveToken = await getLiveOperatorToken();
      if (liveToken) {
        redirect("/login?reason=expired");
      }
    }
    redirect("/login");
  }

  if (session.role !== "operator") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <section className="max-w-md rounded-lg border border-status-sos/30 bg-surface p-6">
          <h1 className="text-lg font-bold text-status-sos">Akses Ditolak</h1>
          <p className="mt-2 text-sm text-ink">
            Halaman operasional CUAK Command Center hanya tersedia untuk operator berwenang.
          </p>
          <Link
            href="/login"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary-strong px-4 py-2 text-sm font-semibold text-white"
          >
            Kembali ke Halaman Masuk
          </Link>
        </section>
      </main>
    );
  }

  return (
    <ConsoleProvider key={session.id} operator={session}>
      <ConsoleShell>{children}</ConsoleShell>
    </ConsoleProvider>
  );
}

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-sm font-medium text-muted">
          Memuat konsol operasional CUAK...
        </div>
      }
    >
      <AuthenticatedConsoleGate>{children}</AuthenticatedConsoleGate>
    </Suspense>
  );
}
