import { redirect } from "next/navigation";

/** Signing up and signing in are one phone number step now; old links keep working. */
export default function SignupPage() {
  redirect("/signin");
}
