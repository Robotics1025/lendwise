import { redirect } from "next/navigation";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export default async function Home() {
  redirect((await getDevBorrowerId()) ? "/apply" : "/dev-sign-in");
}
