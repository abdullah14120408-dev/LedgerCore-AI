// Paddle checkout (live payment route): returns the data the browser
// needs to open Paddle.js Checkout for a plan. Paddle.js opens the
// checkout overlay in the browser — this route creates no transaction
// and takes no payment. The plan is unlocked ONLY by the Paddle
// webhook (/api/paddle/webhook), never by the success page.
// Honest failure modes: 401 when not signed in, 503 when Paddle or
// the plan's price ID is not configured. No payment is ever faked.
import { NextResponse } from "next/server";
import {
  getPaddleClientToken,
  paddleEnv,
  paddlePriceIdForPlan,
} from "../../../../lib/paddle";
import { getServerUser } from "../../../../lib/supabase-server";

export async function POST(req: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in first — checkout needs an account." },
      { status: 401 }
    );
  }
  let body: { planId?: unknown } = {};
  try {
    body = (await req.json()) as { planId?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const planId = typeof body.planId === "string" ? body.planId : "";
  if (planId !== "PRO" && planId !== "BUSINESS") {
    return NextResponse.json(
      { error: "planId must be PRO or BUSINESS. FREE needs no payment." },
      { status: 400 }
    );
  }
  const clientToken = getPaddleClientToken();
  const priceId = paddlePriceIdForPlan(planId);
  if (!clientToken || !priceId) {
    return NextResponse.json(
      {
        error: `Paddle is not configured for ${planId}. Set NEXT_PUBLIC_PADDLE_CLIENT_TOKEN and ${
          planId === "PRO"
            ? "NEXT_PUBLIC_PADDLE_PRICE_PRO"
            : "NEXT_PUBLIC_PADDLE_PRICE_BUSINESS"
        } in Vercel (sandbox first) — no payment was processed.`,
      },
      { status: 503 }
    );
  }
  const origin = new URL(req.url).origin;
  return NextResponse.json({
    priceId,
    clientToken,
    environment: paddleEnv(),
    customerEmail: user.email ?? "",
    customData: { userId: user.id, planId },
    successUrl: `${origin}/billing?checkout=success&provider=paddle`,
  });
}
