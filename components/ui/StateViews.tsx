"use client";

import { RefreshSpinIcon, SosBeaconIcon, UnconfirmedQuestionIcon } from "@/components/ui/Icons";

export function LoadingPanel({ label }: { label: string }) {
  return (
    <section
      aria-busy="true"
      aria-live="polite"
      className="rounded-lg border border-border bg-surface p-6"
    >
      <div className="flex items-center gap-3 text-sm font-medium text-navy">
        <RefreshSpinIcon className="h-4 w-4 animate-spin text-primary-strong" />
        <span>{label}</span>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="h-20 animate-pulse rounded-lg bg-canvas" />
        <div className="h-20 animate-pulse rounded-lg bg-canvas" />
        <div className="h-20 animate-pulse rounded-lg bg-canvas" />
      </div>
    </section>
  );
}

export function ErrorPanel({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <section
      role="alert"
      className="rounded-lg border border-status-sos/30 bg-status-sos-soft p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <SosBeaconIcon className="mt-0.5 h-5 w-5 shrink-0 text-status-sos" />
          <div>
            <h2 className="text-sm font-bold text-status-sos">{title}</h2>
            <p className="mt-1 text-sm text-ink">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-status-sos/35 bg-surface px-4 py-2 text-sm font-semibold text-status-sos transition hover:bg-status-sos-soft"
          >
            Muat Ulang Data
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function EmptyPanel({
  title,
  description,
  actionLabel,
  onAction,
  variant = "default",
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  variant?: "default" | "glass";
}) {
  const isGlass = variant === "glass";
  return (
    <section
      className={
        isGlass
          ? "cuak-liquid-glass p-6 text-center"
          : "rounded-lg border border-border bg-surface p-6 text-center"
      }
    >
      <div
        className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full text-muted ${
          isGlass ? "cuak-glass-inset" : "bg-canvas"
        }`}
      >
        <UnconfirmedQuestionIcon className="h-5 w-5" />
      </div>
      <h2 className="mt-3 text-base font-semibold text-navy">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className={
            isGlass
              ? "cuak-liquid-btn mt-4 inline-flex min-h-11 items-center justify-center px-5 py-2 text-sm font-semibold text-navy hover:text-primary-strong"
              : "mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary-strong px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy"
          }
        >
          {actionLabel}
        </button>
      ) : null}
    </section>
  );
}
