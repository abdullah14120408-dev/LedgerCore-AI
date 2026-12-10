// Persistent usage (server): GET returns the signed-in user's usage
// from Supabase usage_records; POST increments one kind. Without a
// signed-in user or Supabase, GET reports source "local-fallback" so
// the UI can label it honestly instead of pretending it is enforced.
import { NextResponse } from "next/server";
import {
  getServerUsage,
  incrementServerUsage,
  type UsageKind,
} from "../../../lib/usage-server";

const KINDS: UsageKind[] = ["aiRequests", "documents", "workflows"];

export async function GET() {
  const result: Record<string, unknown> = {};
  for (const kind of KINDS) {
    result[kind] = await getServerUsage(kind);
  }
  const anyServer = KINDS.some((k) => result[k] !== null);
  return NextResponse.json({
    source: anyServer ? "supabase" : "local-fallback",
    usage: result,
  });
}

export async function POST(req: Request) {
  let body: { kind?: unknown } = {};
  try {
    body = (await req.json()) as { kind?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const kind = body.kind;
  if (kind !== "aiRequests" && kind !== "documents" && kind !== "workflows") {
    return NextResponse.json(
      { error: "kind must be aiRequests, documents or workflows." },
      { status: 400 }
    );
  }
  await incrementServerUsage(kind);
  return NextResponse.json({ ok: true });
}
