import type { Metadata } from "next";

import { ProductDetail } from "@/components/products/Products";
import { NoAccess } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!can(me.roles, "products")) return <NoAccess area="Products" />;
  return <ProductDetail productId={id} />;
}
