/** localStorage key, the same as the borrower portal and website. */
export const THEME_KEY = "lw-theme";

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme.
 * Order: saved choice, then the operating-system setting. A plain module (not "use client"): the
 * root layout is a server component and must get the string itself, not a client reference.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}})();`;
