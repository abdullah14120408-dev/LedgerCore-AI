"use client";

import { useEffect, useState } from "react";
import { getActivity, type ActivityItem } from "../../lib/store";

export default function ActivityPage() {
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  useEffect(() => {
    const items = [...getActivity()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    setActivity(items);
  }, []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Activity History</h1>
        <p className="mt-1 text-slate-600">
          Everything you have done in LedgerCore AI, newest first.
        </p>
      </header>

      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        {activity.length === 0 ? (
          <p className="text-sm text-slate-500">
            No activity yet. Calculations, uploads, reports and workflow runs
            will appear here as you use the app.
          </p>
        ) : (
          <ul className="space-y-3 text-sm">
            {activity.map((a) => {
              const d = new Date(a.createdAt);
              const when = Number.isNaN(d.getTime())
                ? a.createdAt
                : d.toLocaleString();
              return (
                <li key={a.id} className="border-b border-slate-100 pb-3">
                  <p>{a.text}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{when}</p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
