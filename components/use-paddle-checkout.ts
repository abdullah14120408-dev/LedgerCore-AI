"use client";

// Shared Paddle.js checkout used by the billing page and the
// post-login choose-plan page, so both run the exact same flow:
// POST /api/paddle/checkout for price/customer/customData, then open
// the Paddle.js overlay. The plan is unlocked ONLY by the Paddle
// webhook, never by the checkout success page. Without a client
// token the paid buttons stay disabled with an honest note.
import { useEffect, useState } from "react";
import { initializePaddle, type Paddle } from "@paddle/paddle-js";

export function usePaddleCheckout() {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paddle, setPaddle] = useState<Paddle | null>(null);
  const [paddleReady, setPaddleReady] = useState(false);

  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
    if (!token) return;
    const env =
      process.env.NEXT_PUBLIC_PADDLE_ENV === "production"
        ? "production"
        : "sandbox";
    // eventCallback surfaces Paddle's real checkout error (code/detail)
    // instead of only the overlay's generic "Something went wrong".
    void initializePaddle({
      environment: env,
      token,
      eventCallback: (event) => {
        if (event.name === "checkout.error") {
          const detail =
            (event as { detail?: string }).detail ??
            (event as { code?: string }).code ??
            "unknown error";
          setNotice(
            `Paddle checkout failed (${detail}). No payment was processed — please try again or contact support.`
          );
        }
      },
    })
      .then((p) => {
        setPaddle(p ?? null);
        setPaddleReady(Boolean(p));
      })
      .catch(() => setPaddleReady(false));
  }, []);

  async function checkoutPaddle(planId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/paddle/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = (await res.json()) as {
        priceId?: string;
        customerEmail?: string;
        customData?: { userId: string; planId: string };
        successUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.priceId) {
        setNotice(
          data.error ??
            "Checkout could not be started. Paddle is not configured — no payment was processed."
        );
        return;
      }
      if (!paddle) {
        setNotice(
          "Paddle.js did not load (no client token). Set NEXT_PUBLIC_PADDLE_CLIENT_TOKEN in Vercel — no payment was processed."
        );
        return;
      }
      // Paddle's CheckoutCustomerEmail type requires a real email string.
      // Passing customer: { email: "" } when the session email is missing
      // sends an invalid email to Paddle, which fails the checkout with
      // only the generic "Something went wrong" overlay. Omit the
      // customer object entirely when there is no email — Paddle then
      // collects the email in the checkout form itself.
      const email = (data.customerEmail ?? "").trim();
      paddle.Checkout.open({
        items: [{ priceId: data.priceId, quantity: 1 }],
        ...(email ? { customer: { email } } : {}),
        customData: data.customData ?? { userId: "", planId },
        ...(data.successUrl
          ? { settings: { successUrl: data.successUrl } }
          : {}),
      });
    } catch {
      setNotice("Checkout could not be started. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return { notice, setNotice, busy, setBusy, paddleReady, checkoutPaddle };
}
