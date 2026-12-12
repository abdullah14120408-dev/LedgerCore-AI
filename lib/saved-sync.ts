// LedgerCore AI — saved calculations in Supabase (saved_results).
// When signed in, every saved calculation is also stored in the
// user's own saved_results rows (RLS: own rows only), so history
// follows the account across devices. Signed out / demo mode:
// localStorage only, and the UI says so honestly.
import { supabase } from "./supabase";
import type { SavedCalculation } from "./store";

export type CloudSaved = SavedCalculation & { cloudId: string };

async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function pushSavedToCloud(
  c: Omit<SavedCalculation, "id" | "createdAt">,
): Promise<boolean> {
  try {
    const user = await currentUser();
    if (!supabase || !user) return false;
    // saved_results.user_id references public.users — ensure mirror row.
    await supabase.from("users").upsert({ id: user.id, email: user.email ?? "" });
    const { error } = await supabase.from("saved_results").insert({
      user_id: user.id,
      tool: c.tool,
      workspace: c.workspace,
      title: c.title,
      inputs: c.inputs,
      result: typeof c.result === "string" ? { text: c.result } : c.result,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function fetchCloudSaved(): Promise<CloudSaved[] | null> {
  try {
    const user = await currentUser();
    if (!supabase || !user) return null;
    const { data, error } = await supabase
      .from("saved_results")
      .select("id, tool, workspace, title, inputs, result, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error || !data) return null;
    return data.map((r) => ({
      id: r.id as string,
      cloudId: r.id as string,
      tool: r.tool as string,
      workspace: (r.workspace as string) || "",
      title: r.title as string,
      inputs: (r.inputs ?? {}) as Record<string, unknown>,
      result: (r.result ?? {}) as Record<string, unknown>,
      createdAt: r.created_at as string,
    }));
  } catch {
    return null;
  }
}

export async function deleteCloudSaved(cloudId: string): Promise<boolean> {
  try {
    const user = await currentUser();
    if (!supabase || !user) return false;
    const { error } = await supabase
      .from("saved_results")
      .delete()
      .eq("id", cloudId)
      .eq("user_id", user.id);
    return !error;
  } catch {
    return false;
  }
}
