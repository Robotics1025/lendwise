import type { Metadata } from "next";

import { LegalCallout, LegalPage, LegalSection, legalLinkClass } from "@/components/LegalPage";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

const PHONE_HREF = `tel:${LEGAL.phone.replace(/[^\d+]/g, "")}`;
const WHATSAPP_HREF = `tel:${LEGAL.whatsapp.replace(/[^\d+]/g, "")}`;

export const metadata: Metadata = {
  title: `Terms & Conditions | ${BRAND.name}`,
  description: `Borrower eligibility, transparent total cost disclosures, repayment rules, and UMRA complaints escalation for ${BRAND.name} (${LEGAL.entityName}).`,
  alternates: { canonical: "/terms" },
  openGraph: {
    title: `Terms & Conditions | ${BRAND.name}`,
    description: `Eligibility, pricing transparency, repayment rules, and UMRA complaints route for ${BRAND.name}.`,
    url: "/terms",
  },
};

export default function TermsPage() {
  return (
    <LegalPage
      currentPath="/terms"
      eyebrow="Terms & Conditions"
      title="Terms & Conditions"
      lead={`These terms apply when you use the ${BRAND.name} mobile app or website. Every individual loan also has its own Loan Agreement showing the exact cost of that loan; if they differ, the Loan Agreement applies to that loan.`}
      lastUpdated="December 2026"
    >
      <LegalSection id="terms-operator" title="1. Who we are">
        <p>
          {BRAND.name} is a trading name of <strong>{LEGAL.entityName}</strong>, company registration number{" "}
          {LEGAL.companyNumber}, regulated by the Uganda Microfinance Regulatory Authority (UMRA) as a money lender,
          licence number {LEGAL.umraLicence}. Our registered office is {LEGAL.address}.
        </p>
      </LegalSection>

      <LegalSection id="terms-eligibility" title="2. Borrower eligibility">
        <p>You may open a {BRAND.name} account only if you:</p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>are <strong>18 years or older</strong>;</li>
          <li>live in Uganda;</li>
          <li>hold a valid <strong>National Identification Number (NIN)</strong> and national ID card;</li>
          <li>have an MTN MoMo or Airtel Money number <strong>registered in your own name</strong>; and</li>
          <li>provide true, accurate, and complete information.</li>
        </ul>
        <p>Each person may hold only one account.</p>
      </LegalSection>

      <LegalSection id="terms-security" title="3. Your account and PIN">
        <p>
          Keep your app PIN, password, and mobile device secure. <strong>{BRAND.name} staff will never ask for your app PIN or your mobile money PIN.</strong> Tell us immediately if your phone is lost or you suspect
          unauthorised access so we can block the account to protect you.
        </p>
      </LegalSection>

      <LegalSection id="terms-disclosure" title="4. Transparent total cost disclosure and how loans work">
        <ol className="list-decimal space-y-2 pl-6">
          <li><strong>Apply:</strong> Choose an amount and term inside your borrowing limit and answer the application questions.</li>
          <li><strong>Review:</strong> We verify your identity and assess your ability to repay. If declined, we tell you the main reason.</li>
          <li>
            <strong>Offer (Key Facts):</strong> Before you accept anything, we show you a Key Facts summary and Loan
            Agreement clearly listing:
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>the exact amount you will receive on mobile money;</li>
              <li>every fee, itemised separately;</li>
              <li>the interest rate, monthly and as an annual equivalent;</li>
              <li>the <strong>total cost of credit</strong> and the <strong>total amount you will repay</strong>;</li>
              <li>each instalment amount and due date; and</li>
              <li>what happens if a payment is late.</li>
            </ul>
          </li>
          <li><strong>Accept:</strong> Nothing is lent until you confirm the offer in the app. Offers expire if not accepted in time.</li>
          <li><strong>Verified payout:</strong> We disburse to your mobile money line. Your loan activates only after disbursement is verified and confirmed.</li>
          <li><strong>No hidden charges:</strong> We charge only the interest and fees shown in your accepted Loan Agreement.</li>
        </ol>
      </LegalSection>

      <LegalSection id="terms-repayment" title="5. Repayment rules">
        <p>
          You repay through the app using mobile money (approving the prompt on your phone) or another approved method
          shown in the app. You receive a receipt for every confirmed payment.
        </p>
        <h3 className="font-raleway mt-2 text-xl font-bold text-[var(--fw-ink)]">Early repayment</h3>
        <p>
          You may repay part or all of your loan early <strong>at any time without penalty</strong>. How interest is
          reduced upon early repayment is set out in your Loan Agreement.
        </p>
        <h3 className="font-raleway mt-2 text-xl font-bold text-[var(--fw-ink)]">Late payment and collections</h3>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>We will send reminders and offer to discuss a realistic payment plan if you face hardship.</li>
          <li>
            Late payment charges apply only if stated in your Loan Agreement under our approved policy and within
            Ugandan law. Late interest is simple interest on the overdue amount only — never compounded — and your
            base interest rate is never raised because a payment is late.
          </li>
          <li>Missed payments may be reported to licensed credit reference bureaus and may pause new borrowing until cleared.</li>
          <li>
            <strong>Fair collections:</strong> no threats, no harassment, no shaming, and no contacting your friends,
            family, or employer about your debt.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="terms-limits-credit" title="6. Borrowing limits, credit reporting, and messages">
        <p>
          Borrowing limits start at an initial level and may increase under our published limit policy when you repay
          on time — higher limits are offered for your agreement, never forced. With your consent, we check your credit
          history with licensed Ugandan credit reference bureaus and report both on-time and missed repayments as
          required by law and UMRA.
        </p>
        <p>
          Service messages (sign-in codes, receipts, reminders, offers, and security alerts) are part of holding an
          account. Marketing messages are sent only if you opt in, and you can opt out at any time. Non-urgent
          messages are sent between 8am and 7pm.
        </p>
      </LegalSection>

      <LegalSection id="terms-prohibited" title="7. Prohibited uses and account closure">
        <p>
          You must not give false information, use another person&apos;s identity or mobile money number, apply on
          behalf of someone else, use {BRAND.name} for unlawful activity (including fraud or money laundering), or
          attempt to disrupt the app or website.
        </p>
        <p>
          You may close your account at any time once no loan balance is outstanding. We may suspend or close an
          account for breach of these terms, suspected fraud, or legal requirements. To request account closure and
          personal data deletion, visit our{" "}
          <a href="/delete-account" className={legalLinkClass}>
            Account &amp; Data Deletion page
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection id="terms-changes-law" title="8. Changes, responsibility, and governing law">
        <p>
          We will give you at least <strong>30 days&apos; notice</strong> before changing these terms, our fees, or our
          rates. Changes never alter a loan you already accepted unless you agree. We provide our service with
          reasonable care and skill, and are not responsible for outages outside our control (such as mobile network
          downtime) or losses caused by sharing your PIN.
        </p>
        <p>
          These terms are governed by the laws of Uganda, including the Tier 4 Microfinance Institutions and Money
          Lenders Act, 2016. Nothing in these terms takes away your statutory rights.
        </p>
      </LegalSection>

      <LegalSection id="terms-complaints" title="9. Complaints and UMRA escalation route">
        <p>We want to resolve every concern quickly and fairly. We will never treat you worse because you complained.</p>
        <ol className="list-decimal space-y-2 pl-6">
          <li>
            <strong>Contact {BRAND.name}:</strong> Reach our support team in the app, by phone at{" "}
            <a href={PHONE_HREF} className={legalLinkClass}>
              {LEGAL.phone}
            </a>
            , on WhatsApp at{" "}
            <a href={WHATSAPP_HREF} className={legalLinkClass}>
              {LEGAL.whatsapp}
            </a>
            , by email at{" "}
            <a href={`mailto:${LEGAL.email}`} className={legalLinkClass}>
              {LEGAL.email}
            </a>
            , or by writing to {LEGAL.address}.
          </li>
          <li>
            <strong>Acknowledgement:</strong> We acknowledge your complaint within <strong>3 working days</strong> and
            give you a reference number.
          </li>
          <li>
            <strong>Final response:</strong> We aim to give you a final answer within <strong>14 days</strong> (noting
            counsel confirmation against UMRA consumer protection guidelines of 2 weeks and digital lending guidelines
            of 30 days).
          </li>
          <li>
            <strong>Escalate to UMRA:</strong> If you are not satisfied with our answer or we do not respond in time,
            you can escalate directly to the <strong>Uganda Microfinance Regulatory Authority (UMRA)</strong>:
          </li>
        </ol>
        <LegalCallout title="UMRA Complaints Escalation">
          <p>
            Toll-free:{" "}
            <a href="tel:0800111449" className={legalLinkClass}>
              0800 111 449
            </a>
          </p>
          <p>
            Email:{" "}
            <a href="mailto:complaints@umra.go.ug" className={legalLinkClass}>
              complaints@umra.go.ug
            </a>
          </p>
        </LegalCallout>
        <p>
          For complaints specifically about how your personal data is handled, see our{" "}
          <a href="/privacy" className={legalLinkClass}>
            Privacy Policy
          </a>{" "}
          or contact the Personal Data Protection Office (PDPO) at www.pdpo.go.ug.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
