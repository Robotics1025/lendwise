import { redirect } from "next/navigation";

type SearchParams = Promise<{ email?: string | string[] }>;

/** Old "check your email for a link" address: sign-up now uses a code. */
export default async function CheckEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).email;
  redirect(typeof raw === "string" ? `/signup/verify?email=${encodeURIComponent(raw)}` : "/signup");
}
