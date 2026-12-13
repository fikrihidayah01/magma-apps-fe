"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConsoleTopbar } from "@/components/layout/ConsoleTopbar";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { CloseXIcon, LogoutExitIcon } from "@/components/ui/Icons";
import { clearAllAnalysisDraftHandoffs } from "@/features/analysis/analysisHandoffUtils";
import { clearAllStoredBatchRefs } from "@/features/broadcast/broadcastHistoryUtils";
import { useConsole } from "@/features/console/ConsoleContext";
import { apiClient } from "@/lib/api/client";

export function ConsoleShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { operator, allowedRegions } = useConsole();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const isFullBleedMap =
    pathname === "/monitoring" || pathname.startsWith("/monitoring/");

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }
    function handleUnauthorized() {
      clearAllStoredBatchRefs();
      clearAllAnalysisDraftHandoffs();
      // Full reload clears client router cache and Context state on session expiry.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login?reason=expired");
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("cuak:unauthorized", handleUnauthorized);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("cuak:unauthorized", handleUnauthorized);
    };
  }, []);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiClient.post("/auth/logout");
    } finally {
      clearAllStoredBatchRefs();
      clearAllAnalysisDraftHandoffs();
      // Full reload clears client router cache and Context state on logout (PRD W-00 AC).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar (240px) */}
      <aside
        aria-label="Navigasi utama"
        className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface lg:flex"
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-4">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-strong font-mono text-xs font-bold text-white"
          >
            CK
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-navy">
              CUAK Command Center
            </p>
            <p className="truncate text-[11px] font-medium leading-tight text-muted">
              Find My CUAK (Operator)
            </p>
          </div>
        </div>

        <SidebarNav />

        <div className="space-y-3 border-t border-border p-3.5">
          <div className="rounded-lg border border-border bg-canvas p-3">
            <p className="text-xs font-semibold text-navy">{operator.name}</p>
            <p className="mt-0.5 text-xs text-muted">{operator.agencyLabel}</p>
            <p className="mt-2 font-mono text-[11px] text-muted">
              Cakupan: {allowedRegions.map((r) => r.name).join(", ") || "Memuat..."}
            </p>
          </div>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-status-sos/30 bg-status-sos-soft px-4 text-sm font-semibold text-status-sos transition hover:bg-status-sos hover:text-white disabled:opacity-60"
          >
            <LogoutExitIcon className="h-4 w-4 shrink-0" />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-[600] lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-obsidian/45"
          />
          <aside
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col bg-surface shadow-lg"
          >
            <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-4">
              <span className="min-w-0 truncate text-sm font-bold text-navy">
                CUAK Command Center
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border text-ink hover:bg-canvas"
              >
                <CloseXIcon />
              </button>
            </div>
            <SidebarNav onNavigate={() => setMobileMenuOpen(false)} />
            <div className="space-y-3 border-t border-border p-4">
              <div>
                <p className="text-xs font-semibold text-navy">{operator.name}</p>
                <p className="mt-0.5 text-xs text-muted">{operator.agencyLabel}</p>
                <p className="mt-2 font-mono text-[11px] text-muted">
                  Cakupan: {allowedRegions.map((r) => r.name).join(", ") || "Memuat..."}
                </p>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-status-sos/30 bg-status-sos-soft px-4 text-sm font-semibold text-status-sos transition hover:bg-status-sos hover:text-white disabled:opacity-60"
              >
                <LogoutExitIcon className="h-4 w-4 shrink-0" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content with sticky Topbar */}
      <div
        className={
          isFullBleedMap
            ? "flex min-h-dvh flex-col md:h-dvh md:overflow-hidden lg:pl-60"
            : "min-h-dvh lg:pl-60"
        }
      >
        <ConsoleTopbar
          mobileMenuOpen={mobileMenuOpen}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          loggingOut={loggingOut}
          onLogout={handleLogout}
        />

        <main
          className={
            isFullBleedMap
              ? "relative z-0 flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:h-[calc(100dvh-4rem)]"
              : "relative z-0 w-full px-4 py-5 lg:px-6 lg:py-6"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
