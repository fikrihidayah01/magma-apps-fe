"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ComponentType } from "react";
import {
  AnalysisChartIcon,
  BroadcastWaveIcon,
  ChevronDownIcon,
  DashboardGridIcon,
  FamilyCircleIcon,
  RadarMapIcon,
} from "@/components/ui/Icons";
import {
  BROADCAST_SUB_ITEMS,
  SECONDARY_NAV_ITEMS,
  TOP_NAV_ITEMS,
  isNavRouteActive,
  type SidebarNavIconKey,
  type SidebarNavItem,
} from "@/components/layout/sidebarNavItems";

const NAV_ICONS: Record<SidebarNavIconKey, ComponentType<{ className?: string }>> = {
  dashboard: DashboardGridIcon,
  monitoring: RadarMapIcon,
  families: FamilyCircleIcon,
  analysis: AnalysisChartIcon,
};

function renderTopLink(
  item: SidebarNavItem,
  pathname: string,
  onNavigate?: () => void
) {
  const Icon = NAV_ICONS[item.iconKey];
  const active = isNavRouteActive(pathname, item.href);
  return (
    <Link
      key={item.href}
      href={item.href}
      onClick={onNavigate}
      className={`relative flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
        active
          ? "border border-primary-strong/20 bg-gradient-to-r from-primary-soft to-[#fff9f5] text-primary-strong shadow-[0_2px_10px_-3px_rgba(236,101,43,0.22)]"
          : "border border-transparent text-ink hover:border-border/60 hover:bg-surface hover:text-navy hover:shadow-xs"
      }`}
    >
      {active ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary-strong"
        />
      ) : null}
      <Icon className="h-4 w-4 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}

export function SidebarNav({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isBroadcastRoute = isNavRouteActive(pathname, "/broadcast");

  const [prevIsBroadcast, setPrevIsBroadcast] = useState(isBroadcastRoute);
  const [broadcastOpen, setBroadcastOpen] = useState(isBroadcastRoute);

  if (isBroadcastRoute !== prevIsBroadcast) {
    setPrevIsBroadcast(isBroadcastRoute);
    setBroadcastOpen(isBroadcastRoute);
  }

  function handleToggleBroadcast() {
    if (!isBroadcastRoute) {
      setBroadcastOpen(true);
      router.push("/broadcast");
      onNavigate?.();
      return;
    }
    setBroadcastOpen((prev) => !prev);
  }

  return (
    <nav aria-label="Menu utama" className="flex-1 space-y-1.5 p-3">
      {TOP_NAV_ITEMS.map((item) => renderTopLink(item, pathname, onNavigate))}

      <div>
        <button
          type="button"
          aria-expanded={broadcastOpen}
          onClick={handleToggleBroadcast}
          className={`relative flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
            isBroadcastRoute
              ? "border border-primary-strong/20 bg-gradient-to-r from-primary-soft to-[#fff9f5] text-primary-strong shadow-[0_2px_10px_-3px_rgba(236,101,43,0.22)]"
              : "border border-transparent text-ink hover:border-border/60 hover:bg-surface hover:text-navy hover:shadow-xs"
          }`}
        >
          <span className="flex items-center gap-3">
            <BroadcastWaveIcon className="h-4 w-4 shrink-0" />
            <span>Broadcast</span>
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
              broadcastOpen ? "rotate-0" : "-rotate-90"
            }`}
          />
        </button>

        {broadcastOpen ? (
          <div className="mt-1.5 ml-5 space-y-1 border-l border-border pl-3">
            {BROADCAST_SUB_ITEMS.map((sub) => {
              const subActive = pathname === sub.href;
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={onNavigate}
                  className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    subActive
                      ? "bg-primary-strong text-white shadow-[0_4px_12px_-3px_rgba(184,61,10,0.35)]"
                      : "text-ink hover:bg-surface hover:text-navy"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      subActive ? "bg-white" : "bg-muted/45"
                    }`}
                  />
                  <span>{sub.label}</span>
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>

      {SECONDARY_NAV_ITEMS.map((item) => renderTopLink(item, pathname, onNavigate))}
    </nav>
  );
}
