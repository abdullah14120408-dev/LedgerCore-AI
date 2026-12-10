// Stripe webhook (test mode): verifies the Stripe signature and updates
// the Supabase `subscriptions` table. Never trust an unverified payload.
// Events handled: checkout.session.completed (new subscription),
// customer.subscription.updated / deleted (plan/status changes).
// If STRIPE_WEBHOOK_SECRET or the Supabase service key is missing the
// route answers 503 so Stripe retries instead of silently dropping it.
import { NextResponse } from "next/server";
import { getStripe } from "../../../../lib/stripe";
import { createServiceSupabaseClient } from "../../../../lib/supabase-server";

export async function POST(req: Request) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !webhookSecret) {
    return NextResponse.json(
      {
        error:
          "Stripe webhook is not configured (STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET missing).",
      },
      { status: 503 }
    );
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header." }, { status: 400 });
  }
  const rawBody = await req.text();
  let event: ReturnType<typeof stripe.webhooks.constructEvent>;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${err instanceof Error ? err.message : "unknown error"}` },
      { status: 400 }
    );
  }

  const service = createServiceSupabaseClient();
  if (!service) {
    return NextResponse.json(
      { error: "Supabase service key is not configured; subscription could not be recorded." },
      { status: 503 }
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const userId =
      typeof session.metadata?.userId === "string" ? session.metadata.userId : null;
    const planId =
      typeof session.metadata?.planId === "string" ? session.metadata.planId : null;
    const subscriptionId =
      typeof session.subscription === "string" ? session.subscription : null;
    if (userId && planId && subscriptionId) {
      // No unique constraint on user_id exists, so upsert onConflict
      // cannot be used here: update the matching row, else insert one.
      const { data: existing } = await service
        .from("subscriptions")
        .select("id")
        .eq("stripe_subscription_id", subscriptionId)
        .maybeSingle();
      if (existing) {
        await service
          .from("subscriptions")
          .update({ user_id: userId, plan_id: planId, status: "active" })
          .eq("stripe_subscription_id", subscriptionId);
      } else {
        await service.from("subscriptions").insert({
          user_id: userId,
          plan_id: planId,
          stripe_subscription_id: subscriptionId,
          status: "active",
        });
      }
    }
  } else if (
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const subscription = event.data.object;
    const status =
      event.type === "customer.subscription.deleted"
        ? "cancelled"
        : subscription.status === "past_due"
          ? "past_due"
          : subscription.status === "trialing"
            ? "trialing"
            : "active";
    const periodEnd = (
      subscription as unknown as { current_period_end?: number }
    ).current_period_end;
    await service
      .from("subscriptions")
      .update({
        status,
        current_period_end: periodEnd
          ? new Date(periodEnd * 1000).toISOString()
          : null,
      })
      .eq("stripe_subscription_id", subscription.id);
  }

  return NextResponse.json({ received: true });
}
