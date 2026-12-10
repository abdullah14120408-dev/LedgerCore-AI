// Stripe customer portal (test mode): returns a portal URL for the
// signed-in user's current subscription. The Stripe customer is looked
// up from the stored subscription (via Stripe), never from a value the
// browser supplies, so a user cannot open another user's portal.
import { NextResponse } from "next/server";
import { getStripe } from "../../../../lib/stripe";
import {
  createServiceSupabaseClient,
  getServerUser,
} from "../../../../lib/supabase-server";

export async function POST(req: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe is not configured — no payment was processed." },
      { status: 503 }
    );
  }
  const service = createServiceSupabaseClient();
  if (!service) {
    return NextResponse.json(
      { error: "Supabase service key is not configured." },
      { status: 503 }
    );
  }
  const { data } = await service
    .from("subscriptions")
    .select("stripe_subscription_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const subscriptionId = (data as { stripe_subscription_id?: string | null } | null)
    ?.stripe_subscription_id;
  if (!subscriptionId) {
    return NextResponse.json(
      { error: "No Stripe subscription is on file for this account yet." },
      { status: 404 }
    );
  }
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;
  const origin = new URL(req.url).origin;
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${origin}/billing`,
  });
  return NextResponse.json({ url: session.url });
}
