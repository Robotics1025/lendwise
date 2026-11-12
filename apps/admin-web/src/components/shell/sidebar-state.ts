"use client";

import { useSyncExternalStore } from "react";

import { SIDEBAR_KEY } from "@/lib/sidebar";

const EVENT = "lw-sidebar-change";

function read(): boolean {
  return document.documentElement.dataset.sidebar === "collapsed";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/** Whether the desktop sidebar is collapsed to icons (false on the server and in the phone drawer). */
export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setSidebarCollapsed(collapsed: boolean): void {
  if (collapsed) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try {
    if (collapsed) localStorage.setItem(SIDEBAR_KEY, "collapsed");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // Storage disabled: the choice still holds for this page view.
  }
  window.dispatchEvent(new Event(EVENT));
}
