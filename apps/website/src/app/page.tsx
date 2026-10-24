import { CalculatorSection } from "@/components/calculator/CalculatorSection";
import { Hero } from "@/components/hero/Hero";
import { getProductCatalogue } from "@/lib/products";
import { getServerQuote } from "@/lib/quotes";

type SearchParams = Promise<{ amount?: string | string[]; months?: string | string[] }>;

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const { primary } = await getProductCatalogue();
  const serverQuote = await getServerQuote(primary, await searchParams);
  return (
    <>
      <Hero product={primary} />
      <CalculatorSection product={primary} serverQuote={serverQuote} />
    </>
  );
}
