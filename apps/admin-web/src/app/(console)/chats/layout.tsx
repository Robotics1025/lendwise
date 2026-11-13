import { HelpDesk } from "@/components/chats/HelpDesk";
import { NoAccessState } from "@/components/pages/NoAccessState";
import { currentMe } from "@/lib/server/page";
import { canReadSupport } from "@/lib/support";

/**
 * Chats is one help desk for `/chats` and `/chats/[id]`. It lives here, in the layout, so picking
 * a conversation changes the URL without reloading the inbox; the pages only set the title.
 */
export default async function ChatsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const me = await currentMe();
  if (!canReadSupport(me.roles)) return <NoAccessState area="Chats" />;
  return (
    <>
      <HelpDesk />
      {children}
    </>
  );
}
