"use client";

import {
  HistoryClockIcon,
  LogoutExitIcon,
  MenuBarsIcon,
  RefreshSpinIcon,
} from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import { useConsole } from "@/features/console/ConsoleContext";
import { formatTimeWib } from "@/lib/geo/hazardMath";

interface ConsoleTopbarProps {
  mobileMenuOpen: boolean;
  onOpenMobileMenu: () => void;
  loggingOut: boolean;
  onLogout: () => void;
}

export function ConsoleTopbar({
  mobileMenuOpen,
  onOpenMobileMenu,
  loggingOut,
  onLogout,
}: ConsoleTopbarProps) {
  const {
    operator,
    lastRefreshedAt,
    refreshNow,
    isRefreshing,
    isStale,
  } = useConsole();

  return (
    <header className="sticky top-0 z-[480] border-b border-border bg-surface px-3 py-2 lg:px-6 lg:py-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 lg:min-h-16 lg:flex-nowrap">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Buka menu navigasi"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-navy transition hover:border-navy lg:hidden"
          >
            <MenuBarsIcon className="h-4 w-4 shrink-0" />
            <span>Menu</span>
          </button>

          <RegionScopeControls
            idPrefix="topbar"
            variant="default"
            layout="row"
            showRadiusBadge
            className="min-w-0 flex-1"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-2.5 text-xs ${
              isStale
                ? "border-status-warn/35 bg-status-warn-soft text-status-warn"
                : "border-border bg-canvas text-ink"
            }`}
          >
            <HistoryClockIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono text-[11px] font-medium tabular-nums">
              {lastRefreshedAt ? formatTimeWib(lastRefreshedAt) : "Menunggu"}
            </span>
            <span className="font-semibold">
              {isStale ? "Tertunda" : lastRefreshedAt ? "Terkini" : "Belum Sinkron"}
            </span>
          </div>

          <button
            type="button"
            onClick={refreshNow}
            disabled={isRefreshing}
            aria-label="Segarkan data operator"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-navy transition hover:border-navy disabled:opacity-55"
          >
            <RefreshSpinIcon
              className={`h-4 w-4 shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>{isRefreshing ? "Menyegarkan..." : "Segarkan"}</span>
          </button>

          <div className="hidden min-w-0 border-l border-border pl-3 text-right xl:block">
            <p className="truncate text-xs font-semibold text-navy">
              {operator.name}
            </p>
            <p className="truncate text-[11px] text-muted">
              {operator.agencyLabel}
            </p>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={onLogout}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-status-sos/30 bg-status-sos-soft px-3 text-xs font-semibold text-status-sos transition hover:bg-status-sos hover:text-white disabled:opacity-60"
          >
            <LogoutExitIcon className="h-4 w-4 shrink-0" />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
