import type { Metadata } from "next";

import { CollectionList } from "@/components/collections/CollectionList";
import { NoAccess } from "@/components/StateViews";
import { canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Collections" />;
  return <CollectionList />;
}
