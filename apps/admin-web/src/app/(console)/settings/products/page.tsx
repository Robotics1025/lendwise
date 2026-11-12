import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { ProductList } from "@/components/products/Products";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage() {
  const me = await currentMe();
  if (!can(me.roles, "products")) return <NoAccess area="Products" />;
  return <ProductList />;
}
