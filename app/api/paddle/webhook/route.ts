// Paddle webhook (live payment route): verifies the Paddle-Signature
// against the raw body and updates the Supabase `subscriptions` table.
// Never trust an unverified payload. Never unlock a plan from the
// checkout success page — only this webhook unlocks a plan.
// Events handled: subscription.created / activated (new subscription),
// subscription.updated (plan/status changes), subscription.canceled
// (cancelled), transaction.completed (payment confirmed),
// transaction.payment_failed (past due).
// If PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET or the Supabase service
// key is missing the route answers 503 so Paddle retries instead of
// silently dropping the event.
//
// NOTE on the subscriptions table: the deployed schema
// (supabase/schema.sql) has a `stripe_subscription_id` column and no
// `paddle_subscription_id` column. The Paddle subscription id is
// stored in that column, labelled here as the provider subscription
// id — it is NOT a Stripe id when it came from Paddle. An optional
// migration adding a dedicated `paddle_subscription_id` column lives
// in supabase/migrations/001_paddle_subscription_id.sql; it is NOT
// required and the code below does not read that column yet.
import { NextResponse } from "next/server";
import { EventName } from "@paddle/paddle-node-sdk";
import { getPaddle, planIdForPaddlePrice } from "../../../../lib/paddle";
import { createServiceSupabaseClient } from "../../../../lib/supabase-server";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Minimal shape of the Paddle objects this route reads. */
type PaddleSubscriptionShape = {
  id?: unknown;
  status?: unknown;
  customData?: Record<string, unknown> | null;
  items?: { price?: { id?: unknown } }[];
  currentBillingPeriod?: { endsAt?: unknown } | null;
};
type PaddleTransactionShape = {
  subscriptionId?: unknown;
  customData?: Record<string, unknown> | null;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Paddle subscription status -> subscriptions.status (DB check). */
function mapStatus(status: string | null): "active" | "past_due" | "cancelled" | "trialing" | null {
  if (status === "active") return "active";
  if (status === "trialing") return "trialing";
  if (status === "past_due") return "past_due";
  if (status === "canceled") return "cancelled";
  // "paused" has no equivalent in the DB status check constraint;
  // store it as cancelled so paid access is revoked until a later
  // subscription.updated event restores the real status.
  if (status === "paused") return "cancelled";
  return null;
}

function planFromSubscription(sub: PaddleSubscriptionShape): string | null {
  const fromCustom = asString(sub.customData?.planId);
  if (fromCustom === "PRO" || fromCustom === "BUSINESS") return fromCustom;
  const priceId = asString(sub.items?.[0]?.price?.id);
  if (priceId) return planIdForPaddlePrice(priceId);
  return null;
}

function periodEnd(sub: PaddleSubscriptionShape): string | null {
  const endsAt = asString(sub.currentBillingPeriod?.endsAt);
  if (!endsAt) return null;
  const d = new Date(endsAt);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Update the row for this provider subscription id, else insert one. */
async function upsertSubscription(
  service: SupabaseClient,
  providerSubscriptionId: string,
  userId: string | null,
  planId: string | null,
  status: "active" | "past_due" | "cancelled" | "trialing",
  currentPeriodEnd: string | null
): Promise<boolean> {
  const { data: existing } = await service
    .from("subscriptions")
    .select("id")
    .eq("stripe_subscription_id", providerSubscriptionId)
    .maybeSingle();
  if (existing) {
    const patch: Record<string, string | null> = { status };
    // Only overwrite the period end when Paddle sent one; a null
    // here means "not in this event", not "no period".
    if (currentPeriodEnd) patch.current_period_end = currentPeriodEnd;
    if (userId) patch.user_id = userId;
    if (planId) patch.plan_id = planId;
    await service
      .from("subscriptions")
      .update(patch)
      .eq("stripe_subscription_id", providerSubscriptionId);
    return true;
  }
  if (!userId || !planId) return false;
  await service.from("subscriptions").insert({
    user_id: userId,
    plan_id: planId,
    // Provider subscription id (Paddle here — see the NOTE at the top).
    stripe_subscription_id: providerSubscriptionId,
    status,
    current_period_end: currentPeriodEnd,
  });
  return true;
}

export async function POST(req: Request) {
  const paddle = getPaddle();
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!paddle || !webhookSecret) {
    return NextResponse.json(
      {
        error:
          "Paddle webhook is not configured (PADDLE_API_KEY / PADDLE_WEBHOOK_SECRET missing).",
      },
      { status: 503 }
    );
  }
  const signature = req.headers.get("paddle-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing paddle-signature header." }, { status: 400 });
  }
  // Raw body first: the signature covers the exact bytes Paddle sent.
  const rawBody = await req.text();
  let event: { eventType: EventName; data: unknown };
  try {
    event = (await paddle.webhooks.unmarshal(rawBody, webhookSecret, signature)) as {
      eventType: EventName;
      data: unknown;
    };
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

  if (
    event.eventType === EventName.SubscriptionCreated ||
    event.eventType === EventName.SubscriptionActivated ||
    event.eventType === EventName.SubscriptionUpdated
  ) {
    const sub = event.data as PaddleSubscriptionShape;
    const subscriptionId = asString(sub.id);
    const status = mapStatus(asString(sub.status));
    if (subscriptionId && status) {
      await upsertSubscription(
        service,
        subscriptionId,
        asString(sub.customData?.userId),
        planFromSubscription(sub),
        status,
        periodEnd(sub)
      );
    }
  } else if (event.eventType === EventName.SubscriptionCanceled) {
    const sub = event.data as PaddleSubscriptionShape;
    const subscriptionId = asString(sub.id);
    if (subscriptionId) {
      await upsertSubscription(
        service,
        subscriptionId,
        asString(sub.customData?.userId),
        planFromSubscription(sub),
        "cancelled",
        periodEnd(sub)
      );
    }
  } else if (event.eventType === EventName.TransactionCompleted) {
    const txn = event.data as PaddleTransactionShape;
    const subscriptionId = asString(txn.subscriptionId);
    if (subscriptionId) {
      // Payment confirmed: mark the subscription active. Only insert
      // when the webhook carries the user and plan (customData).
      const planId = asString(txn.customData?.planId);
      await upsertSubscription(
        service,
        subscriptionId,
        asString(txn.customData?.userId),
        planId === "PRO" || planId === "BUSINESS" ? planId : null,
        "active",
        null
      );
    }
  } else if (event.eventType === EventName.TransactionPaymentFailed) {
    const txn = event.data as PaddleTransactionShape;
    const subscriptionId = asString(txn.subscriptionId);
    if (subscriptionId) {
      await service
        .from("subscriptions")
        .update({ status: "past_due" })
        .eq("stripe_subscription_id", subscriptionId);
    }
  }
  // Any other event type is acknowledged but ignored.

  return NextResponse.json({ received: true });
}
