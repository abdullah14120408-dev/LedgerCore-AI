import { redirect } from "next/navigation";

// Short URL for the real sign-up page at /auth/register.
export default function RegisterRedirect() {
  redirect("/auth/register");
}
