import type { IconName } from "@/components/Icon";

/** Privacy and collections promises (UMRA GL 9(3), GL 15.1; DPPA 2019). Wording is fixed by the plan. */
export const NEVER_DO: { icon: IconName; title: string; text: string }[] = [
  { icon: "eye-off", title: "Your phone stays yours", text: "We never read your contacts, messages or call logs." },
  { icon: "users", title: "Your family stays out of it", text: "We never contact your family or friends about your loan." },
  {
    icon: "id-card",
    title: "No strangers at your door",
    text: "We tell you the name of anyone who will contact you about repayment.",
  },
  { icon: "key-round", title: "Your PIN is private", text: "We never ask for your Mobile Money PIN." },
];
