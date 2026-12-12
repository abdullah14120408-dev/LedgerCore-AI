"use client";

import { useEffect, useState } from "react";
import { checkUsage, incrementUsage } from "../../lib/usage";
import { getCalculations, getDocuments } from "../../lib/store";

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  sources?: string[];
  usedLlm?: boolean;
  note?: string;
};

type AssistantResponse = {
  answer: string;
  sources: string[];
  usedLlm: boolean;
  note?: string;
};

export default function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number; plan: string } | null>(null);
  useEffect(() => { setUsage(checkUsage("aiRequests")); }, []);

  async function send() {
    const question = input.trim();
    if (!question || loading) return;
    setError(null);
    setLoading(true);
    setInput("");

    const calculations = getCalculations();
    const documents = getDocuments();
    const figures: Record<string, number | string | null | undefined> = {};
    for (const c of calculations) {
      if (c.result && typeof c.result === "object") {
        for (const [k, v] of Object.entries(c.result)) {
          if (typeof v === "number" || typeof v === "string") figures[k] = v;
        }
      }
    }
    const context = {
      figures,
      documents: documents.map((d) => ({ name: d.name })),
      history: calculations.slice(0, 10).map((c) => ({
        tool: c.tool,
        title: c.title,
      })),
    };

    const userMessage: ChatMessage = { role: "user", text: question };
    setMessages((prev) => [...prev, userMessage]);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, context }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(
          text || `Assistant request failed with status ${res.status}.`
        );
      }
      const data = (await res.json()) as AssistantResponse;
      incrementUsage("aiRequests");
      setUsage(checkUsage("aiRequests"));
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer,
          sources: data.sources,
          usedLlm: data.usedLlm,
          note: data.note,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while asking the assistant."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">AI Assistant</h1>
        <p className="mt-1 text-slate-600">
          Ask about your own data — your saved calculations and documents.
          The assistant never invents figures, prices or tax rates.
          {usage && <> AI requests this month: {usage.used}/{usage.limit} ({usage.plan} plan).</>}
        </p>
      </header>

      <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        {messages.length === 0 && (
          <p className="text-sm text-slate-500">
            No messages yet. Try asking about a KPI from your figures, or ask
            for a summary of one of your documents.
          </p>
        )}
        {messages.map((m, i) => (
          <div
            key={`${m.role}-${i}`}
            className={`rounded-xl p-4 text-sm ${
              m.role === "user"
                ? "ml-auto max-w-xl bg-blue-700 text-white"
                : "bg-slate-100 text-slate-800"
            }`}
          >
            <p className="whitespace-pre-wrap">{m.text}</p>
            {m.role === "assistant" && (
              <div className="mt-3 space-y-1 text-xs text-slate-500">
                <p>
                  Answered by:{" "}
                  {m.usedLlm ? "LLM (OpenAI)" : "Rule-based engine (no LLM)"}
                </p>
                {m.note && <p>{m.note}</p>}
                {m.sources && m.sources.length > 0 && (
                  <p>Sources: {m.sources.join("; ")}</p>
                )}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <p className="text-sm text-slate-500">Thinking…</p>
        )}
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void send();
          }}
          placeholder="Ask about your figures or documents…"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm focus:border-slate-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={loading || input.trim().length === 0}
          className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          Send
        </button>
      </div>
      <p className="text-xs text-slate-400">
        Your question is answered only from the context sent with it: your
        saved figures, document names and recent tools.
      </p>
    </div>
  );
}
