"use client";

export function AmbientGlassBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-sky-300/20 blur-3xl" />
      <div className="absolute top-40 right-12 h-80 w-80 rounded-full bg-orange-300/15 blur-3xl" />
      <div className="absolute bottom-16 left-1/3 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />
      <div className="absolute right-1/4 bottom-0 h-72 w-72 rounded-full bg-indigo-300/15 blur-3xl" />
    </div>
  );
}
