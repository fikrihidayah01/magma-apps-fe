"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CloseXIcon, LogoutExitIcon, MenuBarsIcon } from "@/components/ui/Icons";
import { SidebarNav } from "@/components/layout/SidebarNav";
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
      // Full reload clears client router cache and Context state on logout (PRD W-00 AC).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside
        aria-label="Navigasi utama"
        className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-border/80 bg-gradient-to-b from-surface via-surface to-[#f7f8fc] shadow-[4px_0_24px_-12px_rgba(17,26,74,0.12)] lg:flex"
      >
        <div className="flex h-16 items-center gap-3 border-b border-border/80 px-5">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary-strong font-mono text-xs font-bold text-white shadow-[0_4px_12px_-2px_rgba(236,101,43,0.45)]"
          >
            CK
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight text-navy">
              CUAK Command Center
            </p>
            <p className="text-[11px] font-medium leading-tight text-muted">
              Find My CUAK (Operator)
            </p>
          </div>
        </div>

        <SidebarNav />

        <div className="space-y-3 border-t border-border/80 p-3.5">
          <div className="cuak-inset p-3">
            <p className="text-xs font-semibold text-navy">{operator.name}</p>
            <p className="mt-0.5 text-xs text-muted">{operator.agencyLabel}</p>
            <p className="mt-2 font-mono text-[11px] text-muted">
              Cakupan: {allowedRegions.map((r) => r.name).join(", ")}
            </p>
          </div>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="cuak-liquid-btn-sos flex min-h-11 w-full items-center justify-center gap-2 px-4 text-sm font-semibold text-status-sos disabled:opacity-60"
          >
            <LogoutExitIcon className="h-4 w-4 shrink-0" />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-obsidian/45"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-surface shadow-lg"
          >
            <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-4">
              <span className="min-w-0 text-sm font-bold text-navy">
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
                  Cakupan: {allowedRegions.map((r) => r.name).join(", ")}
                </p>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="cuak-liquid-btn-sos flex min-h-11 w-full items-center justify-center gap-2 px-4 text-sm font-semibold text-status-sos disabled:opacity-60"
              >
                <LogoutExitIcon className="h-4 w-4 shrink-0" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content (headerless) */}
      <div
        className={
          isFullBleedMap
            ? "flex min-h-screen flex-col md:h-dvh md:overflow-hidden lg:pl-72"
            : "lg:pl-72"
        }
      >
        {!mobileMenuOpen ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className={`cuak-liquid-btn fixed z-[460] inline-flex min-h-10 items-center gap-2 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong lg:hidden ${
              isFullBleedMap ? "top-3 left-1/2 -translate-x-1/2" : "top-3 left-3"
            }`}
          >
            <MenuBarsIcon className="h-4 w-4 shrink-0" />
            <span>Menu</span>
          </button>
        ) : null}

        <main
          className={
            isFullBleedMap
              ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden"
              : "w-full px-4 pt-16 pb-5 lg:px-5 lg:py-5"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
