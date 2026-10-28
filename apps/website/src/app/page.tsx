import { Hero } from "@/components/hero/Hero";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { Commitment } from "@/components/sections/Commitment";
import { Complaints } from "@/components/sections/Complaints";
import { Contact } from "@/components/sections/Contact";
import { Eligibility } from "@/components/sections/Eligibility";
import { Faq } from "@/components/sections/Faq";
import { FeesTable } from "@/components/sections/FeesTable";
import { FlexibleLoans } from "@/components/sections/FlexibleLoans";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { LoanTypes } from "@/components/sections/LoanTypes";
import { NeverDo } from "@/components/sections/NeverDo";
import { Security } from "@/components/sections/Security";
import { TroubleRepaying } from "@/components/sections/TroubleRepaying";
import { WhyChoose } from "@/components/sections/WhyChoose";
import { getProductCatalogue } from "@/lib/products";

/** Section order: owner's reference (docs/design/references/home-reference-v2.png) + required disclosures. */
export default async function HomePage() {
  const { products, primary } = await getProductCatalogue();
  return (
    <>
      <Hero product={primary} />
      <LoanTypes products={products} />
      <FlexibleLoans product={primary} products={products} />
      <WhyChoose products={products} />
      <NeverDo />
      <div className="bg-surface">
        <Commitment />
      </div>
      <HowItWorks />
      <Eligibility />
      <FeesTable product={primary} />
      <div className="section">
        <div className="container-site grid gap-4 lg:grid-cols-3">
          <Security />
          <TroubleRepaying />
          <Complaints />
        </div>
      </div>
      <Faq />
      <Contact />
      <RevealOnScroll />
    </>
  );
}
