"use client";

import type { ReactNode } from "react";
import { MoreDotsVerticalIcon } from "@/components/ui/Icons";

interface CardTitleWithInfoProps {
  title: string;
  description: string;
  badge?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function CardTitleWithInfo({
  title,
  description,
  badge,
  compact = false,
  className,
}: CardTitleWithInfoProps) {
  return (
    <div className={`flex min-w-0 items-center gap-1 ${className ?? ""}`}>
      <div className="group/info relative inline-flex shrink-0 items-center">
        <button
          type="button"
          aria-label={`Deskripsi ${title}`}
          className="-ml-1.5 inline-flex h-8 w-8 cursor-help items-center justify-center rounded-lg text-navy/65 transition hover:text-navy focus-visible:text-navy focus-visible:outline-2 focus-visible:outline-navy"
        >
          <MoreDotsVerticalIcon className="h-[18px] w-[18px]" />
        </button>
        <div
          role="tooltip"
          className={`pointer-events-none invisible absolute top-full left-0 z-30 mt-1.5 max-w-[calc(100vw-3.5rem)] rounded-xl border border-white/85 bg-white/95 p-3 text-xs font-normal leading-relaxed text-ink opacity-0 shadow-[0_12px_28px_-6px_rgba(17,26,74,0.22)] backdrop-blur-md transition duration-150 group-hover/info:visible group-hover/info:opacity-100 group-focus-within/info:visible group-focus-within/info:opacity-100 ${
            compact ? "w-60" : "w-72"
          }`}
        >
          {description}
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2
          className={`font-bold leading-snug text-navy ${
            compact ? "text-sm" : "text-sm sm:text-base"
          }`}
        >
          {title}
        </h2>
        {badge}
      </div>
    </div>
  );
}
