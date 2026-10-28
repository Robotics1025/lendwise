import { PageHeader } from "@/components/StateViews";
import { currentMe } from "@/lib/server/page";

export default async function HomePage() {
  const me = await currentMe();
  return <PageHeader title={`Welcome, ${me.display_name ?? me.email ?? "colleague"}`} lead="Choose an area from the menu." />;
}
