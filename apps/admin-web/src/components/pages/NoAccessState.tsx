import { Lock } from "lucide-react";

import { EmptyState } from "@/components/app/EmptyState";
import { PageHeader } from "@/components/app/PageHeader";

/** A console area this person's roles don't include (Requests, Customers, Chats). */
export function NoAccessState({ area }: { area: string }) {
  return (
    <>
      <PageHeader title={area} />
      <EmptyState icon={Lock} title={`${area} isn't available for your role`} description="Ask an admin if you need access. Your roles are listed in the account menu." />
    </>
  );
}
