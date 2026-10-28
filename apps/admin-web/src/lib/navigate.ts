/**
 * Full page navigation after the session changes (sign-in, set-password, log out). The server must
 * re-render every layout with the new cookie; a soft router.replace + refresh races in Next 15.
 * A separate module so tests can mock it (jsdom cannot navigate).
 */
export function navigateHard(url: string): void {
  window.location.assign(url);
}
