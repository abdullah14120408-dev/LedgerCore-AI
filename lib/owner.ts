// LedgerCore AI — owner identity (server only).
// The Org Owner role is NOT stored in the database or localStorage and
// can never be self-selected: it is derived on the server from the
// signed-in user's verified email matching OWNER_EMAIL. Nobody can make
// themselves Org Owner from the UI. To transfer ownership, change
// OWNER_EMAIL in the server environment (Vercel) — never in the app.
// Never import this file from a "use client" component: it reads a
// server-only env var.

const DEFAULT_OWNER_EMAIL = "abdullah14120408@gmail.com";

export function ownerEmail(): string {
  return (process.env.OWNER_EMAIL || DEFAULT_OWNER_EMAIL)
    .trim()
    .toLowerCase();
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ownerEmail();
}

export type ServerRole = "Org Owner" | "Individual";

export function roleForEmail(email: string | null | undefined): ServerRole {
  return isOwnerEmail(email) ? "Org Owner" : "Individual";
}
