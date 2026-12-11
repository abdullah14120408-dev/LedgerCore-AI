// Who am I? Server-derived identity and role.
// The role comes only from the signed-in user's verified email
// (see lib/owner.ts) — never from anything the client sends, so no
// user can promote themselves to Org Owner.
import { NextResponse } from "next/server";
import { getServerUser } from "../../../lib/supabase-server";
import { roleForEmail } from "../../../lib/owner";

export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({
      signedIn: false,
      email: null,
      role: "Individual",
    });
  }
  return NextResponse.json({
    signedIn: true,
    email: user.email ?? null,
    role: roleForEmail(user.email),
  });
}
