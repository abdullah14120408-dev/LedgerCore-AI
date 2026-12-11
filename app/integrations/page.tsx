"use client";

import { useEffect, useState } from "react";

type Integration = {
  id: string;
  name: string;
  description: string;
};

const INTEGRATIONS: Integration[] = [
  {
    id: "google-drive",
    name: "Google Drive",
    description: "Import documents and spreadsheets from Google Drive.",
  },
  {
    id: "onedrive",
    name: "OneDrive",
    description: "Import documents and spreadsheets from OneDrive.",
  },
  {
    id: "stripe",
    name: "Stripe",
    description: "Take subscription payments through Stripe checkout.",
  },
  {
    id: "email",
    name: "Email",
    description: "Send reports and alerts by email.",
  },
  {
    id: "economic-data",
    name: "Economic data APIs",
    description: "Pull GDP, inflation and market indicators from public APIs.",
  },
];

function noteKey(id: string) {
  return `lc.integration.notes.${id}`;
}

export default function IntegrationsPage() {
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    const loaded: Record<string, string> = {};
    for (const ig of INTEGRATIONS) {
      loaded[ig.id] = localStorage.getItem(noteKey(ig.id)) ?? "";
    }
    setNotes(loaded);
  }, []);

  function saveNote(id: string, value: string) {
    setNotes((prev) => ({ ...prev, [id]: value }));
    try {
      localStorage.setItem(noteKey(id), value);
    } catch {
      // Local storage unavailable; the note is kept in memory only.
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Integrations</h1>
        <p className="mt-1 text-slate-600">
          None of these integrations is wired up yet. Each one needs real
          credentials and an approved connection flow before it can do
          anything — nothing here is connected, and nothing here claims to be.
        </p>
      </header>

      <div className="space-y-4">
        {INTEGRATIONS.map((ig) => (
          <div
            key={ig.id}
            className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{ig.name}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {ig.description}
                </p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                Not connected — requires credentials
              </span>
            </div>
            <div className="mt-4">
              <label
                htmlFor={`notes-${ig.id}`}
                className="text-sm font-medium"
              >
                Label / notes (stored locally in this browser only)
              </label>
              <input
                id={`notes-${ig.id}`}
                type="text"
                value={notes[ig.id] ?? ""}
                onChange={(e) => saveNote(ig.id, e.target.value)}
                placeholder="e.g. “Use for client invoices”"
                className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      <p className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-4 text-sm text-slate-600">
        Never paste API keys, tokens or passwords into this page. Credentials
        belong in server-side environment variables (.env.local), never in the
        browser.
      </p>
    </div>
  );
}
