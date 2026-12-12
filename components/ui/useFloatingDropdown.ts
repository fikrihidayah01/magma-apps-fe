"use client";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from "react";

const emptySubscribe = () => () => {};

/**
 * Hydrates cleanly before portaling floating dropdown menus to document.body,
 * allowing CSS backdrop-filter blur to sample underlying cards and maps directly.
 */
export function useFloatingDropdown(
  triggerRef: RefObject<HTMLElement | null>,
  open: boolean,
  options?: {
    align?: "left" | "right" | "stretch";
    placement?: "down" | "up";
  }
) {
  const align = options?.align ?? "left";
  const placement = options?.placement ?? "down";
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [floatingStyle, setFloatingStyle] = useState<CSSProperties | null>(null);

  const syncPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const baseStyle: CSSProperties = {
      position: "fixed",
      zIndex: 1200,
      minWidth: rect.width,
    };

    if (placement === "up") {
      baseStyle.bottom = Math.max(8, window.innerHeight - rect.top + gap);
    } else {
      baseStyle.top = Math.min(window.innerHeight - 64, rect.bottom + gap);
    }

    if (align === "stretch") {
      baseStyle.left = rect.left;
      baseStyle.width = rect.width;
    } else if (align === "right") {
      baseStyle.right = Math.max(8, window.innerWidth - rect.right);
    } else {
      baseStyle.left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - rect.width - 8)
      );
    }

    setFloatingStyle(baseStyle);
  }, [align, placement, triggerRef]);

  useEffect(() => {
    if (!open) return;

    const rafId = window.requestAnimationFrame(syncPosition);
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", syncPosition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", syncPosition, true);
    };
  }, [open, syncPosition]);

  return { isClient, floatingStyle, syncPosition };
}

export function findEnabledOptionIndex(
  options: readonly { disabled?: boolean }[],
  fromLast = false
): number {
  if (!fromLast) return options.findIndex((option) => !option.disabled);
  for (let i = options.length - 1; i >= 0; i -= 1) {
    if (!options[i].disabled) return i;
  }
  return -1;
}

export function findAdjacentEnabledOptionIndex(
  options: readonly { disabled?: boolean }[],
  fromIndex: number,
  step: 1 | -1
): number {
  if (options.length === 0) return -1;
  if (fromIndex < 0 || fromIndex >= options.length) {
    return findEnabledOptionIndex(options, step === -1);
  }
  for (let i = fromIndex + step; i >= 0 && i < options.length; i += step) {
    if (!options[i].disabled) return i;
  }
  return !options[fromIndex]?.disabled ? fromIndex : -1;
}
