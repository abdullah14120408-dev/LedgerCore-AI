import { redirect } from "next/navigation";

// Short URL for the real sign-in page at /auth/login.
export default function LoginRedirect() {
  redirect("/auth/login");
}
