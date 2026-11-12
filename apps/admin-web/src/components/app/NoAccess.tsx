import { Lock } from "lucide-react";

import { EmptyState } from "./EmptyState";

/** What a page shows when the signed-in roles cannot use it (the backend would answer 403). */
export function NoAccess({ area }: { area: string }) {
  return (
    <div className="mx-auto grid max-w-lg gap-4 py-10">
      <h1 className="sr-only">{area}</h1>
      <EmptyState icon={Lock} title={`${area} isn't available for your role`} description="Ask an admin if you need access. Your roles are listed in the account menu." />
    </div>
  );
}
