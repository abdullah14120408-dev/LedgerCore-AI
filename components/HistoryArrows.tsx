"use client";

// Browser-style back / forward arrows (like Chrome/Safari), shown in
// the top header on every page.
export default function HistoryArrows() {
  const btn =
    "inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-base leading-none text-slate-200 shadow-sm transition hover:border-blue-400 hover:bg-blue-600 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-400/60";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        aria-label="Back"
        title="Back"
        className={btn}
        onClick={() => window.history.back()}
      >
        ←
      </button>
      <button
        type="button"
        aria-label="Forward"
        title="Forward"
        className={btn}
        onClick={() => window.history.forward()}
      >
        →
      </button>
    </div>
  );
}
