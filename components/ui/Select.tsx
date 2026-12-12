"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CheckMarkIcon, ChevronDownIcon } from "@/components/ui/Icons";
import {
  findAdjacentEnabledOptionIndex,
  findEnabledOptionIndex,
  useFloatingDropdown,
} from "@/components/ui/useFloatingDropdown";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  id: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  menuAlign?: "left" | "right";
  ariaLabel?: string;
  variant?: "default" | "glass";
}

export function Select<T extends string = string>({
  id,
  value,
  options,
  onChange,
  disabled = false,
  placeholder,
  className,
  menuAlign = "left",
  ariaLabel,
  variant = "default",
}: SelectProps<T>) {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const shouldScrollRef = useRef(false);
  const suppressLabelClickRef = useRef(false);
  const clearSuppressTimerRef = useRef<number | null>(null);
  const clearPointerReleaseRef = useRef<(() => void) | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const open = isOpen && !disabled;
  const { isClient, floatingStyle, syncPosition } = useFloatingDropdown(
    triggerRef,
    open,
    { align: menuAlign }
  );
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const validActiveIndex =
    activeIndex >= 0 &&
    activeIndex < options.length &&
    !options[activeIndex].disabled
      ? activeIndex
      : -1;
  const activeOptionId =
    open && validActiveIndex >= 0
      ? `${reactId}-option-${validActiveIndex}`
      : undefined;

  function resolveInitialActiveIndex(preferLast = false): number {
    if (selectedIndex >= 0 && !options[selectedIndex].disabled) {
      return selectedIndex;
    }
    return findEnabledOptionIndex(options, preferLast);
  }

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function commitSelection(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  }

  function openMenu(nextActiveIndex: number) {
    if (disabled) return;
    shouldScrollRef.current = true;
    syncPosition();
    setActiveIndex(nextActiveIndex);
    setIsOpen(true);
  }

  function clearLabelClickSuppression() {
    suppressLabelClickRef.current = false;
    if (clearSuppressTimerRef.current !== null) {
      window.clearTimeout(clearSuppressTimerRef.current);
      clearSuppressTimerRef.current = null;
    }
    if (clearPointerReleaseRef.current) {
      clearPointerReleaseRef.current();
      clearPointerReleaseRef.current = null;
    }
  }

  useEffect(() => () => clearLabelClickSuppression(), []);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        (containerRef.current?.contains(target) ||
          listboxRef.current?.contains(target))
      ) {
        return;
      }

      const label = target instanceof Element ? target.closest("label") : null;
      const isAssociatedLabel =
        label !== null &&
        (label.htmlFor === id ||
          (triggerRef.current !== null && label.contains(triggerRef.current)));

      if (isAssociatedLabel) {
        clearLabelClickSuppression();
        suppressLabelClickRef.current = true;

        const scheduleClear = () => {
          clearPointerReleaseRef.current?.();
          clearPointerReleaseRef.current = null;
          clearSuppressTimerRef.current = window.setTimeout(() => {
            suppressLabelClickRef.current = false;
            clearSuppressTimerRef.current = null;
          }, 0);
        };

        document.addEventListener("pointerup", scheduleClear, { once: true });
        document.addEventListener("pointercancel", scheduleClear, {
          once: true,
        });
        clearPointerReleaseRef.current = () => {
          document.removeEventListener("pointerup", scheduleClear);
          document.removeEventListener("pointercancel", scheduleClear);
        };
      }

      setIsOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [id, open]);

  useEffect(() => {
    if (!open || !shouldScrollRef.current || validActiveIndex < 0) return;
    shouldScrollRef.current = false;
    optionRefs.current[validActiveIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, validActiveIndex]);

  function handleTriggerPointerDown() {
    clearLabelClickSuppression();
  }

  function handleTriggerClick() {
    if (suppressLabelClickRef.current) {
      clearLabelClickSuppression();
      return;
    }
    if (disabled) return;
    if (open) {
      setIsOpen(false);
      return;
    }
    openMenu(resolveInitialActiveIndex(false));
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;

    if (!open) {
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "ArrowDown"
      ) {
        event.preventDefault();
        openMenu(resolveInitialActiveIndex(false));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        openMenu(resolveInitialActiveIndex(true));
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        shouldScrollRef.current = true;
        setActiveIndex(
          findAdjacentEnabledOptionIndex(options, validActiveIndex, 1)
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        shouldScrollRef.current = true;
        setActiveIndex(
          findAdjacentEnabledOptionIndex(options, validActiveIndex, -1)
        );
        break;
      case "Home":
        event.preventDefault();
        shouldScrollRef.current = true;
        setActiveIndex(findEnabledOptionIndex(options, false));
        break;
      case "End":
        event.preventDefault();
        shouldScrollRef.current = true;
        setActiveIndex(findEnabledOptionIndex(options, true));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (validActiveIndex >= 0) commitSelection(validActiveIndex);
        break;
      case "Escape":
        event.preventDefault();
        closeMenu(true);
        break;
      case "Tab":
        setIsOpen(false);
        break;
      default:
        break;
    }
  }

  function handleContainerBlur(event: FocusEvent<HTMLDivElement>) {
    const nextFocused = event.relatedTarget;
    if (
      nextFocused instanceof Node &&
      (containerRef.current?.contains(nextFocused) ||
        listboxRef.current?.contains(nextFocused))
    ) {
      return;
    }
    setIsOpen(false);
  }

  const listboxNode =
    open && floatingStyle ? (
      <ul
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        aria-labelledby={id}
        style={floatingStyle}
        className={`max-h-64 max-w-[calc(100vw-2rem)] overflow-y-auto p-1 ${
          variant === "glass"
            ? "cuak-glass-dropdown rounded-xl"
            : "rounded-lg border border-border bg-surface shadow-[0_1px_3px_rgba(17,26,74,0.08)]"
        }`}
      >
        {options.length === 0 ? (
          <li role="presentation" className="px-3 py-2 text-sm text-muted">
            Tidak ada opsi tersedia
          </li>
        ) : (
          options.map((option, index) => {
            const isSelected = option.value === value;
            const isActive = index === validActiveIndex;
            const isDisabled = Boolean(option.disabled);

            let stateClass =
              variant === "glass"
                ? "text-ink hover:bg-white/85 hover:text-navy"
                : "text-ink hover:bg-canvas hover:text-navy";
            if (isDisabled) {
              stateClass = "cursor-not-allowed text-muted opacity-60";
            } else if (isSelected) {
              stateClass = isActive
                ? "bg-primary-soft font-semibold text-primary-strong ring-1 ring-inset ring-primary-strong/25"
                : "bg-primary-soft font-semibold text-primary-strong";
            } else if (isActive) {
              stateClass =
                variant === "glass" ? "bg-white/85 text-navy" : "bg-canvas text-navy";
            }

            return (
              <li
                key={`${option.value}-${index}`}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                id={`${reactId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={isDisabled || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => {
                  if (!isDisabled) setActiveIndex(index);
                }}
                onClick={() => {
                  if (!isDisabled) commitSelection(index);
                }}
                className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                  isDisabled ? "cursor-not-allowed" : "cursor-pointer"
                } ${stateClass}`}
              >
                <span className="truncate">{option.label}</span>
                {isSelected ? (
                  <CheckMarkIcon className="h-4 w-4 shrink-0 text-primary-strong" />
                ) : null}
              </li>
            );
          })
        )}
      </ul>
    ) : null;

  return (
    <div
      ref={containerRef}
      onBlur={handleContainerBlur}
      className={className ? `relative ${className}` : "relative"}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        disabled={disabled}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-sm font-medium text-navy transition disabled:cursor-not-allowed ${
          variant === "glass"
            ? `cuak-liquid-glass-sub rounded-xl disabled:opacity-55 ${
                open ? "ring-1 ring-navy/20" : "hover:border-white"
              }`
            : `rounded-lg border bg-surface disabled:bg-canvas disabled:text-muted disabled:hover:border-border ${
                open
                  ? "border-navy ring-1 ring-navy/15"
                  : "border-border hover:border-navy"
              }`
        }`}
      >
        <span className={selectedOption ? "truncate" : "truncate text-muted"}>
          {selectedOption?.label ?? placeholder ?? ""}
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {isClient && listboxNode ? createPortal(listboxNode, document.body) : null}
    </div>
  );
}
