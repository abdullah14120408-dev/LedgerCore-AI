"use client";

// Refresh button for the top-right corner of the header, sitting
// right beside the dark mode toggle. Reloads the current page.
export default function RefreshButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      aria-label="Refresh"
      title="Refresh"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-slate-200 shadow-sm transition hover:border-teal-300/70 hover:bg-teal-500/20 hover:text-white focus:outline-none focus:ring-2 focus:ring-teal-300/60"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <path d="M21 3v6h-6" />
      </svg>
    </button>
  );
}
