"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  CheckMarkIcon,
  ChevronDownIcon,
  RadarMapIcon,
} from "@/components/ui/Icons";
import { useFloatingDropdown } from "@/components/ui/useFloatingDropdown";
import { BASEMAP_OPTIONS, type BasemapId } from "@/features/monitoring/mapBasemaps";

interface MapBasemapSwitcherProps {
  value: BasemapId;
  onChange: (id: BasemapId) => void;
  id?: string;
  menuPlacement?: "down" | "up";
  className?: string;
}

export function MapBasemapSwitcher({
  value,
  onChange,
  id,
  menuPlacement = "down",
  className,
}: MapBasemapSwitcherProps) {
  const reactId = useId();
  const triggerId = id ?? `${reactId}-basemap-select`;
  const listboxId = `${reactId}-basemap-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { isClient, floatingStyle, syncPosition } = useFloatingDropdown(
    triggerRef,
    isOpen,
    { align: "stretch", placement: menuPlacement }
  );

  const selectedIndex = BASEMAP_OPTIONS.findIndex((option) => option.id === value);
  const selectedOption =
    selectedIndex >= 0 ? BASEMAP_OPTIONS[selectedIndex] : BASEMAP_OPTIONS[0];
  const validActiveIndex =
    activeIndex >= 0 && activeIndex < BASEMAP_OPTIONS.length ? activeIndex : -1;
  const activeOptionId =
    isOpen && validActiveIndex >= 0
      ? `${reactId}-basemap-option-${validActiveIndex}`
      : undefined;

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function openMenu(initialIndex?: number) {
    const fallbackIndex = selectedIndex >= 0 ? selectedIndex : 0;
    syncPosition();
    setActiveIndex(initialIndex ?? fallbackIndex);
    setIsOpen(true);
  }

  function commitSelection(index: number) {
    const option = BASEMAP_OPTIONS[index];
    if (!option) return;
    onChange(option.id);
    closeMenu(true);
  }

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        (containerRef.current?.contains(target) ||
          listboxRef.current?.contains(target))
      ) {
        return;
      }
      setIsOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isOpen]);

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!isOpen) {
      if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openMenu(selectedIndex >= 0 ? selectedIndex : 0);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        openMenu(
          selectedIndex >= 0 ? selectedIndex : BASEMAP_OPTIONS.length - 1
        );
      }
      return;
    }

    const baseIndex =
      validActiveIndex >= 0
        ? validActiveIndex
        : selectedIndex >= 0
          ? selectedIndex
          : 0;

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex(Math.min(BASEMAP_OPTIONS.length - 1, baseIndex + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex(Math.max(0, baseIndex - 1));
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(BASEMAP_OPTIONS.length - 1);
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
    isOpen && floatingStyle ? (
      <ul
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        aria-labelledby={triggerId}
        style={floatingStyle}
        className="cuak-glass-dropdown pointer-events-auto max-h-64 overflow-y-auto rounded-xl p-1"
      >
        {BASEMAP_OPTIONS.map((option, index) => {
          const isSelected = option.id === value;
          const isActive = index === validActiveIndex;

          let stateClass = "text-ink hover:bg-white/85 hover:text-navy";
          if (isSelected) {
            stateClass = isActive
              ? "bg-primary-soft font-semibold text-primary-strong ring-1 ring-inset ring-primary-strong/25"
              : "bg-primary-soft font-semibold text-primary-strong";
          } else if (isActive) {
            stateClass = "bg-white/85 text-navy";
          }

          return (
            <li
              key={option.id}
              id={`${reactId}-basemap-option-${index}`}
              role="option"
              aria-selected={isSelected}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => commitSelection(index)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition ${stateClass}`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <RadarMapIcon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isSelected ? "text-primary-strong" : "text-muted"
                  }`}
                />
                <span className="truncate">{option.label}</span>
              </span>
              {isSelected ? (
                <CheckMarkIcon className="h-4 w-4 shrink-0 text-primary-strong" />
              ) : null}
            </li>
          );
        })}
      </ul>
    ) : null;

  return (
    <div
      ref={containerRef}
      onBlur={handleContainerBlur}
      className={className ? `relative ${className}` : "relative w-full"}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-label="Pilih gaya peta dasar"
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={`cuak-liquid-glass-sub pointer-events-auto inline-flex min-h-11 w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm font-semibold text-navy transition hover:bg-white/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${
          isOpen
            ? "border-primary-strong/45 ring-2 ring-primary-strong/15"
            : ""
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
            <RadarMapIcon className="h-4 w-4" />
          </span>
          <span className="truncate">{selectedOption.label}</span>
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isClient && listboxNode ? createPortal(listboxNode, document.body) : null}
    </div>
  );
}
