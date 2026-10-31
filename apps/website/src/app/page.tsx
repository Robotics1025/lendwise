import { AboutContact } from "@/components/figma/AboutContact";
import { FaqSection } from "@/components/figma/FaqSection";
import { Hero } from "@/components/figma/Hero";
import { HowItWorks } from "@/components/figma/HowItWorks";
import { Services } from "@/components/figma/Services";
import { getProductCatalogue } from "@/lib/products";

/**
 * The Figma design only (Home page 3:24), in its order: hero, Our Services, How it works, FAQ,
 * About us with the contact form. The navbar and footer are in the layout.
 */
export default async function HomePage() {
  const { products } = await getProductCatalogue();
  return (
    <>
      <Hero />
      <Services products={products} />
      <HowItWorks />
      <div className="fw-font-inter">
        <FaqSection />
      </div>
      <AboutContact />
    </>
  );
}
