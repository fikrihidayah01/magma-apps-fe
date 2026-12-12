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

export interface FloatingTriggerRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
}

export interface FloatingDropdownOptions {
  align?: "left" | "right" | "stretch";
  placement?: "down" | "up";
  maxMenuHeight?: number;
  minPreferredHeight?: number;
}

export function computeFloatingMenuStyle(
  rect: FloatingTriggerRect,
  viewport: { width: number; height: number },
  options?: FloatingDropdownOptions
): CSSProperties {
  const align = options?.align ?? "left";
  const placement = options?.placement ?? "down";
  const maxMenuHeight = options?.maxMenuHeight ?? 256;
  const minPreferredHeight = options?.minPreferredHeight ?? 200;
  const gap = 6;
  const viewportMargin = 8;

  const spaceBelow = Math.max(
    0,
    viewport.height - rect.bottom - gap - viewportMargin
  );
  const spaceAbove = Math.max(0, rect.top - gap - viewportMargin);

  let effectivePlacement = placement;
  if (
    placement === "down" &&
    spaceBelow < minPreferredHeight &&
    spaceAbove > spaceBelow
  ) {
    effectivePlacement = "up";
  } else if (
    placement === "up" &&
    spaceAbove < minPreferredHeight &&
    spaceBelow > spaceAbove
  ) {
    effectivePlacement = "down";
  }

  const baseStyle: CSSProperties = {
    position: "fixed",
    zIndex: 1200,
    minWidth: rect.width,
  };

  if (effectivePlacement === "up") {
    baseStyle.bottom = Math.max(
      viewportMargin,
      viewport.height - rect.top + gap
    );
    baseStyle.maxHeight = `${Math.round(
      Math.min(maxMenuHeight, Math.max(44, spaceAbove))
    )}px`;
  } else {
    baseStyle.top = Math.max(viewportMargin, rect.bottom + gap);
    baseStyle.maxHeight = `${Math.round(
      Math.min(maxMenuHeight, Math.max(44, spaceBelow))
    )}px`;
  }

  if (align === "stretch") {
    baseStyle.left = Math.max(viewportMargin, rect.left);
    baseStyle.width = Math.min(
      rect.width,
      Math.max(0, viewport.width - viewportMargin * 2)
    );
  } else if (align === "right") {
    baseStyle.right = Math.max(viewportMargin, viewport.width - rect.right);
  } else {
    baseStyle.left = Math.max(
      viewportMargin,
      Math.min(rect.left, viewport.width - rect.width - viewportMargin)
    );
  }

  return baseStyle;
}

/**
 * Hydrates cleanly before portaling floating dropdown menus to document.body,
 * allowing CSS backdrop-filter blur to sample underlying cards and maps directly.
 */
export function useFloatingDropdown(
  triggerRef: RefObject<HTMLElement | null>,
  open: boolean,
  options?: FloatingDropdownOptions
) {
  const align = options?.align ?? "left";
  const placement = options?.placement ?? "down";
  const maxMenuHeight = options?.maxMenuHeight;
  const minPreferredHeight = options?.minPreferredHeight;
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
    setFloatingStyle(
      computeFloatingMenuStyle(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        { align, placement, maxMenuHeight, minPreferredHeight }
      )
    );
  }, [align, maxMenuHeight, minPreferredHeight, placement, triggerRef]);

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
