"use client";

import { MessagesSquare } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { canReadCustomers } from "@/lib/servicing";
import { INBOX_POLL_MS, THREAD_POLL_MS } from "@/lib/support";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { chatHref, ChatInbox, TAB_ORDER, type ChatTab } from "./ChatInbox";
import { ChatThread } from "./ChatThread";

/** "/chats/t-1" → "t-1"; "/chats" → null. */
export function chatIdFrom(pathname: string | null): string | null {
  const m = /^\/chats\/([^/]+)\/?$/.exec(pathname ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

/**
 * Chats as a help desk (ADR 0016): the inbox column, the open conversation and its details pane,
 * in one card. It lives in the chats layout, so picking a conversation changes the URL to
 * `/chats/[id]` without reloading the inbox. Phones show the inbox, then the thread with a back
 * button; the details open as a sheet below the widest layout.
 */
export function HelpDesk({ inboxPollMs = INBOX_POLL_MS, threadPollMs = THREAD_POLL_MS }: { inboxPollMs?: number; threadPollMs?: number }) {
  const me = useMe();
  const router = useRouter();
  const routeId = chatIdFrom(usePathname());
  const [selected, setSelected] = useState(routeId);
  const [lastRoute, setLastRoute] = useState(routeId);
  // Back/forward and links change the route: follow it.
  if (routeId !== lastRoute) {
    setLastRoute(routeId);
    setSelected(routeId);
  }
  const asked = useSearchParams().get("status");
  const [tab, setTab] = useState<ChatTab>(() => (TAB_ORDER as readonly string[]).includes(asked ?? "") ? (asked as ChatTab) : "all");
  const [seen, setSeen] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);

  const select = (id: string) => {
    setSelected(id);
    router.push(chatHref(id), { scroll: false });
  };
  const back = () => {
    setSelected(null);
    router.push("/chats", { scroll: false });
  };
  const onRead = useCallback((id: string, at: string) => setSeen((s) => (s[id] === at ? s : { ...s, [id]: at })), []);
  const onChanged = useCallback(() => setRefreshKey((k) => k + 1), []);

  return (
    <div className="flex h-[calc(100dvh-9rem)] min-h-[30rem] overflow-hidden rounded-2xl border border-border bg-card lg:h-[calc(100dvh-9.5rem)]">
      <ChatInbox
        tab={tab}
        onTabChange={setTab}
        selectedId={selected}
        onSelect={select}
        readsCustomers={canReadCustomers(me.roles)}
        seen={seen}
        refreshKey={refreshKey}
        pollMs={inboxPollMs}
        className={cn("w-full lg:w-[19rem] lg:shrink-0 lg:border-r lg:border-border", selected && "max-lg:hidden")}
      />
      {selected ? (
        <ChatThread key={selected} ticketId={selected} pollMs={threadPollMs} onBack={back} onRead={onRead} onChanged={onChanged} />
      ) : (
        <div className="hidden min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-muted/40 p-8 text-center lg:flex dark:bg-background/40">
          <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-border">
            <MessagesSquare className="size-6" />
          </span>
          <p className="font-semibold text-foreground">Pick a conversation</p>
          <p className="max-w-xs text-sm text-muted-foreground">Choose a chat from the inbox to read it and reply. New questions from the app appear at the top.</p>
        </div>
      )}
    </div>
  );
}
