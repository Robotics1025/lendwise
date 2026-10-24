import { Hero } from "@/components/hero/Hero";
import { getProductCatalogue } from "@/lib/products";

export default async function HomePage() {
  const { primary } = await getProductCatalogue();
  return (
    <>
      <Hero product={primary} />
    </>
  );
}
