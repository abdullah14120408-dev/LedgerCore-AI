"use client";

// Browser-style back / forward arrows (like Chrome/Safari), shown in
// the top header on every page.
export default function HistoryArrows() {
  const btn =
    "inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-base leading-none text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-200";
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
