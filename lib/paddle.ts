// Env values pasted into Vercel can silently carry trailing whitespace
// (or a literal "\n" two-character sequence) that String.trim() does
// not remove. Paddle then receives a price ID / token that looks right
// but does not match anything in its dashboard, and the checkout
// overlay fails with only the generic "Something went wrong" error.
// Strip both real whitespace and literal backslash-n / backslash-r.
function cleanEnv(value: string | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\\[nr]/g, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}
// Paddle is the LIVE payment route: Stripe is not available to
// Pakistan-based sellers, so Paddle (Merchant of Record) sells the
// subscription, handles tax/VAT, and pays out to the seller.
// Server only for the API key / webhook secret. The client-side token
// and price IDs are NEXT_PUBLIC_ on purpose — Paddle.js needs them in
// the browser. Returns null when PADDLE_API_KEY is not set, so every
// Paddle API route can answer honestly instead of faking a payment.
// No price, tax rate or key is invented here: price IDs come from env.
import { Environment, Paddle } from "@paddle/paddle-node-sdk";

export type PaddleEnv = "sandbox" | "production";

/** "production" only when explicitly set; anything else is sandbox. */
export function paddleEnv(): PaddleEnv {
  return process.env.NEXT_PUBLIC_PADDLE_ENV === "production"
    ? "production"
    : "sandbox";
}

export function getPaddle(): Paddle | null {
  const key = cleanEnv(process.env.PADDLE_API_KEY);
  if (!key) return null;
  return new Paddle(key, {
    environment:
      paddleEnv() === "production"
        ? Environment.production
        : Environment.sandbox,
  });
}

export const isPaddleConfigured = cleanEnv(process.env.PADDLE_API_KEY) !== null;

/** Browser-safe client-side token for Paddle.js, or null. */
export function getPaddleClientToken(): string | null {
  return cleanEnv(process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN);
}

export function paddlePriceIdForPlan(planId: string): string | null {
  if (planId === "PRO")
    return cleanEnv(process.env.NEXT_PUBLIC_PADDLE_PRICE_PRO);
  if (planId === "BUSINESS")
    return cleanEnv(process.env.NEXT_PUBLIC_PADDLE_PRICE_BUSINESS);
  return null;
}

/** Reverse lookup: a Paddle price ID back to a plan, or null. */
export function planIdForPaddlePrice(priceId: string): string | null {
  if (priceId && priceId === cleanEnv(process.env.NEXT_PUBLIC_PADDLE_PRICE_PRO))
    return "PRO";
  if (priceId && priceId === cleanEnv(process.env.NEXT_PUBLIC_PADDLE_PRICE_BUSINESS))
    return "BUSINESS";
  return null;
}
