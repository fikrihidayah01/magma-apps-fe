export type SidebarNavIconKey =
  | "dashboard"
  | "monitoring"
  | "families"
  | "analysis";

export interface SidebarNavItem {
  href: string;
  label: string;
  iconKey: SidebarNavIconKey;
}

export interface SidebarSubNavItem {
  href: string;
  label: string;
}

export const TOP_NAV_ITEMS: readonly SidebarNavItem[] = [
  { href: "/dashboard", label: "Dashboard", iconKey: "dashboard" },
  { href: "/monitoring", label: "Monitoring Peta", iconKey: "monitoring" },
  { href: "/families", label: "Family Circle", iconKey: "families" },
];

export const BROADCAST_SUB_ITEMS: readonly SidebarSubNavItem[] = [
  { href: "/broadcast", label: "Broadcast SMS" },
  { href: "/broadcast/history", label: "Riwayat" },
];

export const SECONDARY_NAV_ITEMS: readonly SidebarNavItem[] = [
  { href: "/analysis", label: "Analisis AI", iconKey: "analysis" },
];

export function isNavRouteActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
