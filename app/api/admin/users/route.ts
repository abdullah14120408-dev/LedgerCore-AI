// Owner-only user management actions: set plan manually, cancel a
// subscription, disable/enable (Supabase Auth ban), delete a user.
// Every call is owner-only (403 for everyone else). The owner's own
// account can never be targeted — the server rejects it, so the owner
// cannot be locked out or demoted from this panel.
import { NextResponse } from "next/server";
import { requireOwner } from "../../../../lib/admin-auth";
import { isOwnerEmail } from "../../../../lib/owner";

const ACTIONS = [
  "set-plan",
  "cancel-subscription",
  "disable",
  "enable",
  "delete",
] as const;
type Action = (typeof ACTIONS)[number];

const PLANS = ["FREE", "PRO", "BUSINESS"] as const;

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function POST(req: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;
  const { user: caller, service } = auth.ctx;

  let body: { action?: unknown; userId?: unknown; plan?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return badRequest("Request body must be JSON.");
  }

  const action = body.action as Action;
  if (!ACTIONS.includes(action)) {
    return badRequest(
      `Unknown action. Expected one of: ${ACTIONS.join(", ")}.`
    );
  }
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!userId) return badRequest("userId is required.");

  let plan: (typeof PLANS)[number] | null = null;
  if (action === "set-plan") {
    if (!PLANS.includes(body.plan as (typeof PLANS)[number])) {
      return badRequest(`plan must be one of: ${PLANS.join(", ")}.`);
    }
    plan = body.plan as (typeof PLANS)[number];
  }

  // Resolve the target from Supabase Auth (source of truth), never
  // from client-supplied email.
  const { data: targetData, error: targetError } =
    await service.auth.admin.getUserById(userId);
  if (targetError || !targetData?.user) {
    return NextResponse.json(
      { error: `User not found: ${targetError?.message ?? userId}` },
      { status: 404 }
    );
  }
  const target = targetData.user;
  const targetEmail = target.email ?? "";

  if (target.id === caller.id || isOwnerEmail(targetEmail)) {
    return NextResponse.json(
      {
        error:
          "The Org Owner account cannot be changed, disabled or deleted from the admin panel.",
      },
      { status: 403 }
    );
  }

  try {
    if (action === "set-plan" && plan) {
      // subscriptions.user_id references public.users — make sure the
      // mirror row exists before writing the subscription.
      const { error: mirrorError } = await service
        .from("users")
        .upsert({ id: target.id, email: targetEmail }, { onConflict: "id" });
      if (mirrorError) throw new Error(mirrorError.message);

      const providerId = `manual-admin:${target.id}`;
      const { data: existing, error: findError } = await service
        .from("subscriptions")
        .select("id")
        .eq("user_id", target.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (findError) throw new Error(findError.message);

      if (existing) {
        const { error } = await service
          .from("subscriptions")
          .update({
            plan_id: plan,
            status: "active",
            stripe_subscription_id: providerId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await service.from("subscriptions").insert({
          user_id: target.id,
          plan_id: plan,
          status: "active",
          // Provider subscription id column; "manual-admin:<userId>"
          // marks a plan set by hand in the admin panel, not Paddle.
          stripe_subscription_id: providerId,
        });
        if (error) throw new Error(error.message);
      }
      return NextResponse.json({
        ok: true,
        message: `${targetEmail} is now on the ${plan} plan (set manually by the owner).`,
      });
    }

    if (action === "cancel-subscription") {
      const { data: updated, error } = await service
        .from("subscriptions")
        .update({
          status: "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", target.id)
        .neq("status", "cancelled")
        .select("id");
      if (error) throw new Error(error.message);
      if (!updated || updated.length === 0) {
        return badRequest(
          `${targetEmail} has no active subscription to cancel.`
        );
      }
      return NextResponse.json({
        ok: true,
        message: `Subscription cancelled for ${targetEmail}. Note: this cancels access in LedgerCore AI; a live Paddle subscription must also be cancelled in Paddle to stop billing.`,
      });
    }

    if (action === "disable" || action === "enable") {
      const { error } = await service.auth.admin.updateUserById(
        target.id,
        { ban_duration: action === "disable" ? "876000h" : "none" }
      );
      if (error) throw new Error(error.message);
      return NextResponse.json({
        ok: true,
        message:
          action === "disable"
            ? `${targetEmail} has been disabled and can no longer sign in.`
            : `${targetEmail} has been enabled and can sign in again.`,
      });
    }

    if (action === "delete") {
      const { error } = await service.auth.admin.deleteUser(target.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({
        ok: true,
        message: `${targetEmail} has been deleted permanently.`,
      });
    }

    return badRequest("Unsupported action.");
  } catch (e) {
    return NextResponse.json(
      {
        error: `Action failed: ${
          e instanceof Error ? e.message : "unknown error"
        }`,
      },
      { status: 500 }
    );
  }
}
