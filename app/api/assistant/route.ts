import { NextResponse } from "next/server";
import { answerFromData, type EngineContext } from "../../../lib/ai-engine";
import { getServerUsage, incrementServerUsage } from "../../../lib/usage-server";

// ---------------------------------------------------------------------------
// Usage limiting here is IN-MEMORY ONLY: a simple per-minute counter that
// resets when the server restarts and is not shared across instances.
// It is NOT persistent server enforcement. Persistent enforcement belongs
// in Supabase (usage_records + RLS), which this route does not yet use.
// ---------------------------------------------------------------------------
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 60;
let windowStart = Date.now();
let requestCount = 0;

type AssistantRequestBody = {
  question?: unknown;
  context?: unknown;
};

type OpenAiResponse = {
  choices?: { message?: { content?: string } }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseContext(value: unknown): EngineContext {
  if (!isRecord(value)) return {};
  const ctx: EngineContext = {};
  if (isRecord(value.figures)) {
    const figures: Record<string, number | string | null | undefined> = {};
    for (const [k, v] of Object.entries(value.figures)) {
      if (typeof v === "number" || typeof v === "string" || v === null) {
        figures[k] = v;
      }
    }
    ctx.figures = figures;
  }
  if (Array.isArray(value.documents)) {
    ctx.documents = value.documents
      .filter((d): d is Record<string, unknown> => isRecord(d))
      .map((d) => ({
        name: typeof d.name === "string" ? d.name : "Unnamed document",
        text: typeof d.text === "string" ? d.text : undefined,
      }));
  }
  if (typeof value.workspace === "string") ctx.workspace = value.workspace.slice(0, 80);
  if (typeof value.tool === "string") ctx.tool = value.tool.slice(0, 120);
  // Tool inputs/result for "Explain with AI" — bounded so a huge
  // result cannot blow up the LLM prompt.
  for (const key of ["inputs", "result"] as const) {
    if (value[key] !== undefined) {
      const json = JSON.stringify(value[key]);
      if (json && json.length <= 20000) ctx[key] = value[key];
    }
  }
  if (Array.isArray(value.history)) {
    ctx.history = value.history
      .filter((h): h is Record<string, unknown> => isRecord(h))
      .map((h) => ({
        tool: typeof h.tool === "string" ? h.tool : "",
        title: typeof h.title === "string" ? h.title : "",
      }));
  }
  return ctx;
}

export async function POST(req: Request) {
  const now = Date.now();
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now;
    requestCount = 0;
  }
  requestCount += 1;
  if (requestCount > MAX_REQUESTS_PER_MINUTE) {
    return NextResponse.json(
      {
        answer:
          "Too many assistant requests in the last minute. Please wait a moment and try again.",
        sources: [],
        usedLlm: false,
        note: "In-memory rate limit reached (not persistent server enforcement).",
      },
      { status: 429 }
    );
  }

  let body: AssistantRequestBody;
  try {
    body = (await req.json()) as AssistantRequestBody;
  } catch {
    return NextResponse.json(
      { answer: "Invalid JSON body.", sources: [], usedLlm: false },
      { status: 400 }
    );
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) {
    return NextResponse.json(
      { answer: "Please ask a question.", sources: [], usedLlm: false },
      { status: 400 }
    );
  }
  const context = parseContext(body.context);

  // Persistent plan enforcement: when a signed-in user has Supabase
  // usage records, the monthly AI-request limit is enforced here. In
  // demo mode (no user / no Supabase) this check is skipped and only
  // the in-memory per-minute limit below applies.
  const serverUsage = await getServerUsage("aiRequests");
  if (serverUsage && !serverUsage.allowed) {
    return NextResponse.json(
      {
        answer: `Monthly AI request limit reached for your plan (${serverUsage.plan}): ${serverUsage.used}/${serverUsage.limit} used. Upgrade your plan to continue.`,
        sources: [],
        usedLlm: false,
        note: "Persistent usage limit enforced from Supabase.",
      },
      { status: 403 }
    );
  }
  // Count this request against the persistent monthly limit (only when
  // Supabase usage is active; a failed increment must not block the answer).
  if (serverUsage) {
    await incrementServerUsage("aiRequests").catch(() => undefined);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content:
                "You are LedgerCore AI. Answer ONLY from the supplied user context (their figures, documents and history). Never invent figures, prices, tax rates, citations or external statistics. If the context does not contain the answer, say so plainly and say what data is missing.",
            },
            {
              role: "user",
              content: `Question: ${question}\n\nContext (user's own data only):\n${JSON.stringify(context)}`,
            },
          ],
        }),
      });
      if (!res.ok) {
        const fallback = answerFromData(question, context);
        return NextResponse.json({
          ...fallback,
          note: `The LLM request failed (status ${res.status}), so this is a rule-based answer from your data instead.`,
        });
      }
      const data = (await res.json()) as OpenAiResponse;
      const answer = data.choices?.[0]?.message?.content?.trim();
      if (!answer) {
        const fallback = answerFromData(question, context);
        return NextResponse.json({
          ...fallback,
          note: "The LLM returned no answer, so this is a rule-based answer from your data instead.",
        });
      }
      const sources: string[] = [];
      if (context.documents?.length) {
        sources.push(...context.documents.map((d) => `Document: ${d.name}`));
      }
      if (context.figures) sources.push("Figures you entered in this workspace");
      return NextResponse.json({ answer, sources, usedLlm: true });
    } catch {
      const fallback = answerFromData(question, context);
      return NextResponse.json({
        ...fallback,
        note: "The LLM request errored, so this is a rule-based answer from your data instead.",
      });
    }
  }

  const result = answerFromData(question, context);
  return NextResponse.json({
    ...result,
    note: "No LLM key configured — rule-based answer from your data.",
  });
}
