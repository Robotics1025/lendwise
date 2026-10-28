import type { Metadata } from "next";

import { ProductList } from "@/components/products/Products";
import { NoAccess } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage() {
  const me = await currentMe();
  if (!can(me.roles, "products")) return <NoAccess area="Products" />;
  return <ProductList />;
}
