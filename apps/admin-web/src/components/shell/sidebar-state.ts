// No "use client": the root layout (a server component) reads SIDEBAR_INIT_SCRIPT as a string.

import { useSyncExternalStore } from "react";

/** localStorage key for the desktop sidebar's collapsed state. */
export const SIDEBAR_KEY = "lw-sidebar";
const EVENT = "lw-sidebar-change";

/**
 * Runs in <head> before first paint: `data-sidebar="collapsed"` on <html> sets the sidebar width
 * (`--sidebar-w` in globals.css) so the page never jumps when it hydrates.
 */
export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${SIDEBAR_KEY}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}})();`;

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
