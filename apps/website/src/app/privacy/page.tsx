import type { Metadata } from "next";

import { LegalCallout, LegalPage, LegalSection, LegalTable, legalLinkClass } from "@/components/LegalPage";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

const DPO_EMAIL = "dpo@goodisonparkservices.com";
const PHONE_HREF = `tel:${LEGAL.phone.replace(/[^\d+]/g, "")}`;

export const metadata: Metadata = {
  title: `Privacy Policy & Data Protection Notice | ${BRAND.name}`,
  description: `How ${BRAND.name} (${LEGAL.entityName}) collects, protects, shares, and deletes personal data under Uganda's Data Protection and Privacy Act, 2019.`,
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: `Privacy Policy & Data Protection Notice | ${BRAND.name}`,
    description: `How ${BRAND.name} protects borrower personal data under Uganda's Data Protection and Privacy Act, 2019.`,
    url: "/privacy",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      currentPath="/privacy"
      eyebrow="Privacy & Data Protection"
      title="Privacy Policy & Data Protection Notice"
      lead={`This notice explains what personal data ${BRAND.name} collects, why we use it, who we share it with, how long we keep it, and the rights you have under Uganda's Data Protection and Privacy Act, 2019 and Data Protection and Privacy Regulations, 2021.`}
      lastUpdated="December 2026"
    >
      <LegalCallout title="What we never collect">
        <p>
          <strong>
            {BRAND.name} never accesses, reads, or uploads your phone&apos;s contacts list, SMS messages, call logs, or
            photo gallery.
          </strong>{" "}
          When you add a reference, your phone opens its own contact picker and shares only the single name and phone
          number you select. We do not use references for marketing and never contact them to shame you or discuss your
          debt.
        </p>
        <p>
          We never sell your personal data, and we never publish information about you or your loan.
        </p>
      </LegalCallout>

      <LegalSection id="privacy-who-we-are" title="1. Who we are (Data Controller)">
        <p>
          {BRAND.name} is a trading name of <strong>{LEGAL.entityName}</strong>, our registered office at{" "}
          {LEGAL.address}. We decide why and how your personal data is processed, making us the data controller under
          Uganda&apos;s Data Protection and Privacy Act, 2019 (DPPA).
        </p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Company registration number: {LEGAL.companyNumber}</li>
          <li>UMRA money lender licence number: {LEGAL.umraLicence}</li>
          <li>Personal Data Protection Office (PDPO) registration number: {LEGAL.pdpoRegistration}</li>
          <li>
            Support phone:{" "}
            <a href={PHONE_HREF} className={legalLinkClass}>
              {LEGAL.phone}
            </a>
          </li>
          <li>
            Support email:{" "}
            <a href={`mailto:${LEGAL.email}`} className={legalLinkClass}>
              {LEGAL.email}
            </a>
          </li>
          <li>
            Data Protection Officer (DPO):{" "}
            <a href={`mailto:${DPO_EMAIL}`} className={legalLinkClass}>
              {DPO_EMAIL}
            </a>
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="privacy-data-collected" title="2. Categories of personal data we collect">
        <p>We collect only the information needed to verify your identity, assess affordability, pay out and collect loans, protect accounts, and meet legal obligations:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Contact and sign-in details:</strong> mobile phone number, email address (if provided), and a
            hashed (scrambled) PIN or password that we cannot read.
          </li>
          <li>
            <strong>Identity details:</strong> full name, National Identification Number (NIN), national ID card number,
            date of birth, gender, and nationality.
          </li>
          <li>
            <strong>Identity images:</strong> front and back photos of your national ID card and a live selfie. Text
            reading and face-presence checks run on your device; we do not create or store a biometric face template,
            and device fingerprint or face unlock stays strictly on your phone.
          </li>
          <li>
            <strong>Address and questionnaire details:</strong> district, village/parish/area, occupation, employer,
            source of income, monthly income, loan purpose, and optional proof-of-income or profile documents you choose
            to upload.
          </li>
          <li>
            <strong>Mobile money details:</strong> the MTN MoMo or Airtel Money number registered in your own name used
            for disbursement and repayment.
          </li>
          <li>
            <strong>References:</strong> the name and phone number of each contact you individually pick as a reference.
          </li>
          <li>
            <strong>Loan, credit, and consent records:</strong> applications, offers, accepted Loan Agreements,
            disbursements, repayments, balances, borrowing limit levels, decision reasons, and timestamped consent
            records.
          </li>
          <li>
            <strong>Device, app, and optional location data:</strong> app version, device model, operating system, IP
            address, sign-in timestamps, and approximate location only if you grant permission to help prevent fraud.
            Declining location does not stop you from applying.
          </li>
          <li>
            <strong>Messages and third-party verification data:</strong> support messages, complaints, data requests,
            NIRA identity match responses, mobile money confirmations, and credit reference bureau reports (with your
            consent).
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="privacy-lawful-basis" title="3. Why we use your data and lawful basis">
        <LegalTable
          caption="Purposes and lawful bases for processing personal data"
          headers={["Purpose", "Lawful basis"]}
          rows={[
            ["Account creation, sign-in, and fraud/security protection", "Contract with you; legitimate interest in security"],
            ["Identity verification (including NIRA check)", "Legal obligation; your consent"],
            ["Credit assessment, affordability checks, and borrowing limits", "Contract; legal obligation (responsible lending)"],
            ["Credit reference bureau checks and repayment reporting", "Your consent; legal obligation"],
            ["Disbursements, repayments, receipts, and service messages", "Contract; legal obligation"],
            ["Marketing news and offers", "Your opt-in consent only (withdraw at any time)"],
            ["Complaints, data requests, audit records, and AML compliance", "Legal obligation"],
          ]}
        />
        <p>
          Financial information may qualify as special personal data under the DPPA. We apply stricter access controls
          and encryption to protect it.
        </p>
      </LegalSection>

      <LegalSection id="privacy-processors" title="4. Third-party processors and sharing">
        <p>
          We share only the minimum data each service provider (&ldquo;processor&rdquo;) needs to act on our
          instructions under confidentiality and data protection agreements:
        </p>
        <LegalTable
          caption="Third-party processors and categories of recipients"
          headers={["Provider / recipient", "Purpose", "Location"]}
          rows={[
            ["Firebase (Google LLC)", "SMS sign-in codes, push notifications, and static hosting", "Global cloud (regions pending counsel confirmation)"],
            ["Africa's Talking", "SMS delivery for one-time codes and service notifications", "East Africa / Uganda (pending confirmation)"],
            ["ioTec", "NIRA identity verification and mobile money payments", "Uganda (pending confirmation)"],
            ["Flutterwave", "Mobile money payment processing", "Regional cloud (pending confirmation)"],
            ["Credit reference bureaus", "Licensed Ugandan bureaus for credit checks and repayment reporting", "Uganda"],
            ["MTN MoMo & Airtel Money", "Disbursing approved loans and collecting repayments", "Uganda"],
            ["Google Cloud Platform (Cloud Run & Cloud SQL)", "Backend hosting and encrypted storage of account and loan records", "europe-west1 (Belgium) and africa-south1 (Johannesburg)"],
            ["Transactional email (SMTP)", "Sending verification, password reset, and service emails", "Configured SMTP host (pending counsel confirmation)"],
          ]}
        />
        <p>
          We may also disclose data when required by law to regulators or authorities such as UMRA, PDPO, the Financial
          Intelligence Authority, the police, or a court, and to professional advisers (lawyers and auditors) under
          confidentiality.
        </p>
      </LegalSection>

      <LegalSection id="privacy-transfers" title="5. Data stored outside Uganda">
        <p>
          Some processors operate outside Uganda (for example, our database is hosted in Frankfurt, Germany, inside the
          European Union). In line with Section 19 of the DPPA, we select providers subject to strong data protection
          frameworks, put data protection terms in place, encrypt data in transit and identity images at rest, and seek
          your consent to these transfers during onboarding.
        </p>
      </LegalSection>

      <LegalSection id="privacy-retention" title="6. How long we keep your data">
        <p>We keep personal data only for as long as needed for its purpose or to comply with Ugandan law:</p>
        <LegalTable
          caption="Personal data retention schedule"
          headers={["Data category", "Retention period"]}
          rows={[
            ["Borrower account, identity, and loan records", "While your account is open, then 7 years after your last loan closes (pending counsel confirmation against AML obligations of up to 10 years)"],
            ["Applicants who never received a loan", "2 years after the application decision"],
            ["Identity images (national ID photos and selfie)", "Deleted 90 days after a rejected application or account closure, unless needed for an open dispute, complaint, or investigation"],
            ["Marketing preferences", "Until you opt out, plus a record of your opt-out choice"],
            ["Complaints and data requests", "Retained for the legal and audit period confirmed by counsel"],
          ]}
        />
        <p>
          If a dispute, complaint, or legal claim is open, relevant records are kept securely until resolved, then
          deleted or anonymised.
        </p>
      </LegalSection>

      <LegalSection id="privacy-security" title="7. How we protect your data">
        <p>
          We protect your data using encryption in transit (HTTPS/TLS), encryption at rest for identity images, hashed
          PINs and passwords, role-based staff access with logged views of identity documents, and ongoing security
          monitoring. If a personal data breach puts you at risk, we notify the PDPO promptly as required by law and
          inform you where directed.
        </p>
        <p>
          <strong>Keep your PIN secret.</strong> {BRAND.name} staff will never ask for your app PIN or your mobile
          money PIN.
        </p>
      </LegalSection>

      <LegalSection id="privacy-rights" title="8. Your rights and account deletion">
        <p>Under Uganda&apos;s DPPA, you have the right to:</p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Access</strong> a copy of the personal data we hold about you.</li>
          <li><strong>Correct</strong> inaccurate or incomplete details.</li>
          <li><strong>Delete</strong> data we are not legally required to retain, or <strong>object</strong> to processing.</li>
          <li><strong>Withdraw consent</strong> for consent-based processing such as marketing at any time.</li>
          <li><strong>Complain to the Personal Data Protection Office (PDPO)</strong> at www.pdpo.go.ug.</li>
        </ul>
        <p>
          To delete your account and associated data, follow the instructions on our{" "}
          <a href="/delete-account" className={legalLinkClass}>
            Account &amp; Data Deletion page
          </a>{" "}
          (in the app via <strong>Account &rarr; Settings &rarr; Delete my account</strong>, or by emailing{" "}
          <a href={`mailto:${LEGAL.email}`} className={legalLinkClass}>
            {LEGAL.email}
          </a>{" "}
          or{" "}
          <a href={`mailto:${DPO_EMAIL}`} className={legalLinkClass}>
            {DPO_EMAIL}
          </a>
          ). We verify your identity and respond within <strong>30 days</strong>.
        </p>
      </LegalSection>

      <LegalSection id="privacy-children-changes" title="9. Children and updates to this notice">
        <p>
          {BRAND.name} is strictly for adults aged <strong>18 or over</strong>. We do not knowingly collect data from
          children; if we discover an applicant is under 18, we close the application and delete the data unless law
          requires retention.
        </p>
        <p>
          We will notify you in the app, by SMS, push notification, or email before important changes to this policy
          take effect. For full lending rules and UMRA complaints escalation, read our{" "}
          <a href="/terms" className={legalLinkClass}>
            Terms &amp; Conditions
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
