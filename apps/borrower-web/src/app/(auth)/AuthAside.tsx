import { AuthIllustration } from "@/components/auth/AuthIllustration";

/** Right-hand illustration column; hidden on phones so the form comes first. */
export function AuthAside({ note }: { note?: string }) {
  return (
    <div className="hidden items-center justify-center lg:flex">
      <AuthIllustration note={note} />
    </div>
  );
}
