// LedgerCore AI — Stripe (test mode) server helper.
// Server only. Returns null when STRIPE_SECRET_KEY is not set, so every
// Stripe API route can answer honestly instead of faking a payment.
// No price, tax rate or key is invented here: price IDs come from env.
import Stripe from "stripe";

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

export const isStripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);

export function priceIdForPlan(planId: string): string | null {
  if (planId === "PRO") return process.env.STRIPE_PRICE_PRO ?? null;
  if (planId === "BUSINESS") return process.env.STRIPE_PRICE_BUSINESS ?? null;
  return null;
}
