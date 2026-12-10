// Stripe Checkout (test mode): creates a subscription Checkout Session.
// Honest failure modes: 401 when not signed in, 503 when Stripe or the
// plan's price ID is not configured. No payment is ever faked.
import { NextResponse } from "next/server";
import { getStripe, priceIdForPlan } from "../../../../lib/stripe";
import { getServerUser } from "../../../../lib/supabase-server";

export async function POST(req: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in first — checkout needs an account." },
      { status: 401 }
    );
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        error:
          "Stripe is not configured. Set STRIPE_SECRET_KEY in Vercel (test mode) before checkout can run — no payment was processed.",
      },
      { status: 503 }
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
  const priceId = priceIdForPlan(planId);
  if (!priceId) {
    return NextResponse.json(
      {
        error: `No Stripe price ID is configured for ${planId}. Set ${
          planId === "PRO" ? "STRIPE_PRICE_PRO" : "STRIPE_PRICE_BUSINESS"
        } in Vercel — no payment was processed.`,
      },
      { status: 503 }
    );
  }
  const origin = new URL(req.url).origin;
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: user.email,
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: { userId: user.id, planId },
    success_url: `${origin}/billing?checkout=success`,
    cancel_url: `${origin}/billing?checkout=cancelled`,
  });
  return NextResponse.json({ url: session.url });
}
