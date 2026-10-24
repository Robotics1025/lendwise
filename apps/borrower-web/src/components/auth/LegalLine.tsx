import { BRAND } from "@/content/brand";

/** Mailtrap places this above the providers; we do the same. */
export function LegalLine({ action }: { action: "creating" | "using" }) {
  return (
    <p className="text-center text-sm text-text-muted">
      By {action} a {BRAND.name} account, you agree to our{" "}
      <a href="/legal/terms" className="link">
        Terms of Service
      </a>{" "}
      and{" "}
      <a href="/legal/privacy" className="link">
        Privacy Policy
      </a>
      .
    </p>
  );
}
