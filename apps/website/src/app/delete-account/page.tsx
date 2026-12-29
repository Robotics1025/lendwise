import type { Metadata } from "next";

import { LegalCallout, LegalPage, LegalSection, LegalTable, legalLinkClass } from "@/components/LegalPage";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

const DPO_EMAIL = "dpo@goodisonparkservices.com";
const PHONE_HREF = `tel:${LEGAL.phone.replace(/[^\d+]/g, "")}`;
const DELETE_SUBJECT = encodeURIComponent(`Account deletion request - ${BRAND.name}`);
const DELETE_BODY = encodeURIComponent(
  [
    `Hello ${BRAND.name} team,`,
    "",
    "I request deletion of my account and personal data that you are not legally required to retain.",
    "",
    "Full name:",
    "Registered mobile number:",
    "Reason (optional):",
  ].join("\n"),
);

export const metadata: Metadata = {
  title: `Delete Your Account & Data | ${BRAND.name}`,
  description: `How to permanently delete your ${BRAND.name} account and personal data in the app or via email, what is deleted versus legally retained, and our 30-day timeline.`,
  alternates: { canonical: "/delete-account" },
  openGraph: {
    title: `Delete Your Account & Data | ${BRAND.name}`,
    description: `In-app and email instructions to delete your ${BRAND.name} account and personal data.`,
    url: "/delete-account",
  },
};

export default function DeleteAccountPage() {
  return (
    <LegalPage
      currentPath="/delete-account"
      eyebrow="Google Play Account & Data Deletion"
      title="Delete your account & personal data"
      lead={`You can request permanent deletion of your ${BRAND.name} account (operated by ${LEGAL.entityName}) inside the mobile app or by email without reinstalling the app.`}
      lastUpdated="December 2026"
    >
      <LegalCallout title="Before you start">
        <p>
          Any active or outstanding loan balance must be repaid and settled before an account can be closed. Closing
          your account does not cancel money owed under an accepted Loan Agreement.
        </p>
        <p>
          <strong>Security reminder:</strong> Never email your app PIN or mobile money PIN. {BRAND.name} staff will
          never ask for them.
        </p>
      </LegalCallout>

      <LegalSection id="delete-in-app" title="1. Delete your account in the app">
        <ol className="list-decimal space-y-2 pl-6">
          <li>Open the {BRAND.name} mobile app and sign in.</li>
          <li>
            Go to <strong>Account &rarr; Settings &rarr; Delete my account</strong>.
          </li>
          <li>Review the summary of what will be deleted and what must be legally retained.</li>
          <li>Confirm your request. We will send you confirmation once processing is complete.</li>
        </ol>
      </LegalSection>

      <LegalSection id="delete-email" title="2. Request deletion by email (no app access needed)">
        <p>
          If you uninstalled the app, lost access to your device, or prefer to submit a request online, email either
          address below with the subject line <strong>&ldquo;Account deletion request&rdquo;</strong>:
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <a
            href={`mailto:${LEGAL.email}?subject=${DELETE_SUBJECT}&body=${DELETE_BODY}`}
            className="font-dm font-dm-opsz inline-flex min-h-12 items-center justify-center rounded-[24px] bg-[var(--fw-green)] px-4 py-2.5 text-center text-base font-medium text-white [overflow-wrap:anywhere] hover:bg-[#4a45e6] sm:px-6"
          >
            Email {LEGAL.email}
          </a>
          <a
            href={`mailto:${DPO_EMAIL}?subject=${DELETE_SUBJECT}&body=${DELETE_BODY}`}
            className="font-dm font-dm-opsz inline-flex min-h-12 items-center justify-center rounded-[24px] border-2 border-[var(--fw-outline)] px-4 py-2.5 text-center text-base font-medium text-[var(--fw-ink)] [overflow-wrap:anywhere] hover:opacity-80 sm:px-6"
          >
            Email {DPO_EMAIL}
          </a>
        </div>
        <p>Please include in your email:</p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Your full name as registered on the account.</li>
          <li>Your registered Ugandan mobile phone number.</li>
          <li>A clear statement confirming that you want your {BRAND.name} account deleted.</li>
        </ul>
        <p>
          For assistance submitting a request, call{" "}
          <a href={PHONE_HREF} className={legalLinkClass}>
            {LEGAL.phone}
          </a>{" "}
          or write to {LEGAL.entityName}, {LEGAL.address}.
        </p>
      </LegalSection>

      <LegalSection id="delete-scope" title="3. What data is deleted vs legally retained">
        <p>
          Once we verify your identity and confirm there is no unpaid balance or active dispute, we delete or anonymise
          all personal data we do not have a legal obligation to keep:
        </p>
        <LegalTable
          caption="Data deleted versus legally retained after an account deletion request"
          headers={["Data type", "Action on deletion request", "Retention window"]}
          rows={[
            [
              "Sign-in credentials, sessions, and push tokens",
              "Deleted / revoked",
              "Removed when the deletion request is processed",
            ],
            [
              "Marketing preferences and optional profile data",
              "Deleted (we keep only an opt-out marker so we do not message you again)",
              "Removed when processed; opt-out record kept only to honour your preference",
            ],
            [
              "Reference contact details (name and phone number)",
              "Deleted unless tied to an unpaid balance or open dispute",
              "Removed on closure once no dispute or unpaid loan remains",
            ],
            [
              "Identity images (national ID card photos and selfie)",
              "Deleted",
              "Within 90 days after account closure or rejection, unless needed for an open dispute, complaint, or investigation",
            ],
            [
              "Loan, disbursement, repayment, ledger, consent, and audit records (borrowers who took a loan)",
              "Legally retained (restricted, encrypted, never used for marketing)",
              "7 years after your last loan closes (pending counsel confirmation against AML rules of up to 10 years)",
            ],
            [
              "Application records (applicants who never took a loan)",
              "Legally retained (restricted, not used for marketing)",
              "2 years after the application decision",
            ],
            [
              "Open complaints, disputes, or regulatory inquiries",
              "Retained until resolved, then deleted or anonymised",
              "Duration of the active dispute or statutory requirement",
            ],
          ]}
        />
      </LegalSection>

      <LegalSection id="delete-timeline" title="4. 30-day response timeline">
        <p>
          We verify your identity to protect your account against unauthorised deletion requests. We aim to complete
          your request and send written confirmation within <strong>30 days</strong> of receiving it, explaining what
          was deleted and identifying any records that must be retained by law. If an exception requires extra time, we
          will explain why within that 30-day period.
        </p>
        <p>
          If you are not satisfied with how we handle your deletion request, you may complain to Uganda&apos;s Personal
          Data Protection Office (PDPO) at www.pdpo.go.ug.
        </p>
        <p>
          For full details on our data handling and your rights, see our{" "}
          <a href="/privacy" className={legalLinkClass}>
            Privacy Policy
          </a>{" "}
          and{" "}
          <a href="/terms" className={legalLinkClass}>
            Terms &amp; Conditions
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
