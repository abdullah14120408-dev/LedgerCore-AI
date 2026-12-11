// LedgerCore AI — owner identity (server only).
// The Org Owner role is NOT stored in the database or localStorage and
// can never be self-selected: it is derived on the server from the
// signed-in user's verified email matching the owner email list.
// Nobody can make themselves Org Owner from the UI. To change owners,
// set OWNER_EMAILS (comma-separated) in the server environment
// (Vercel) — never in the app. OWNER_EMAIL (single) is still honoured
// for backward compatibility. Never import this file from a
// "use client" component: it reads server-only env vars.

const DEFAULT_OWNER_EMAILS = [
  "abdullah14120408@gmail.com",
  "ledgercoreai@gmail.com",
];

function parseEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0);
}

export function ownerEmails(): string[] {
  const fromList = parseEmails(process.env.OWNER_EMAILS);
  if (fromList.length > 0) return fromList;
  const fromSingle = parseEmails(process.env.OWNER_EMAIL);
  if (fromSingle.length > 0) return fromSingle;
  return [...DEFAULT_OWNER_EMAILS];
}

// Kept for backward compatibility: the primary (first) owner email.
export function ownerEmail(): string {
  return ownerEmails()[0];
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ownerEmails().includes(email.trim().toLowerCase());
}

export type ServerRole = "Org Owner" | "Individual";

export function roleForEmail(email: string | null | undefined): ServerRole {
  return isOwnerEmail(email) ? "Org Owner" : "Individual";
}
