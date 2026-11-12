/**
 * Cookie that remembers whether the desktop sidebar is expanded ("true") or collapsed to icons
 * ("false"). The shadcn SidebarProvider writes it; the (console) layout reads it on the server, so
 * the first HTML already has the right width and nothing jumps when the page hydrates.
 */
export const SIDEBAR_COOKIE = "lw_sidebar";

/** Expanded unless the cookie says "false" (a first visit gets the full menu). */
export function sidebarOpenFrom(value: string | undefined): boolean {
  return value !== "false";
}
