import { RevealOnScroll } from "@/components/RevealOnScroll";
import { AboutContact } from "@/components/figma/AboutContact";
import { FaqSection } from "@/components/figma/FaqSection";
import { Hero } from "@/components/figma/Hero";
import { HowItWorks } from "@/components/figma/HowItWorks";
import { LegalBar } from "@/components/figma/LegalBar";
import { Services } from "@/components/figma/Services";
import { FigmaSiteFooter } from "@/components/figma/SiteFooter";
import { Complaints } from "@/components/sections/Complaints";
import { Eligibility } from "@/components/sections/Eligibility";
import { FeesTable } from "@/components/sections/FeesTable";
import { NeverDo } from "@/components/sections/NeverDo";
import { Security } from "@/components/sections/Security";
import { TroubleRepaying } from "@/components/sections/TroubleRepaying";
import { getProductCatalogue } from "@/lib/products";

/**
 * Section order follows the Figma design (Home page 3:24): hero, Our Services, How it works, FAQ,
 * About us with the contact form, footer. The required disclosures (eligibility, fees, safety,
 * trouble repaying, complaints, data promises) are not in the design and sit between How it works
 * and the FAQ, which refers to the fees table above it.
 */
export default async function HomePage() {
  const { products, primary } = await getProductCatalogue();
  return (
    <>
      <Hero />
      <Services products={products} />
      <HowItWorks />
      <div className="bg-surface">
        <Eligibility />
        <FeesTable product={primary} />
        <div className="section">
          <div className="container-site grid gap-4 lg:grid-cols-3">
            <Security />
            <TroubleRepaying />
            <Complaints />
          </div>
        </div>
        <NeverDo />
      </div>
      <div className="fw-font-inter">
        <FaqSection />
      </div>
      <AboutContact />
      <div className="fw-font-footer">
        <FigmaSiteFooter />
      </div>
      <LegalBar />
      <RevealOnScroll />
    </>
  );
}
