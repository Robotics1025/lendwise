/** localStorage key for the desktop sidebar's collapsed state. */
export const SIDEBAR_KEY = "lw-sidebar";

/**
 * Runs in <head> before first paint: `data-sidebar="collapsed"` on <html> sets the sidebar width
 * (`--sidebar-w` in globals.css) so the page never jumps when it hydrates. A plain module, so the
 * root layout (a server component) gets the string itself.
 */
export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${SIDEBAR_KEY}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}})();`;
