/**
 * Phone sign-in through Firebase Authentication (docs/api/mvp-contract.md, POST /v1/auth/phone).
 * The Firebase web config is public by design; access is limited by Firebase's authorised domains.
 * The SDK is imported only when someone asks for a code, so it never weighs on other pages.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

export function isPhoneSignInConfigured(): boolean {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

export type ConfirmCode = (code: string) => Promise<string>;

/** Sends the SMS. The returned function trades the code for a Firebase ID token for the backend. */
export async function sendSmsCode(phoneNumber: string, recaptchaContainer: HTMLElement): Promise<ConfirmCode> {
  const [{ initializeApp, getApps }, { getAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut }] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);
  const auth = getAuth(getApps()[0] ?? initializeApp(config));
  const verifier = new RecaptchaVerifier(auth, recaptchaContainer, { size: "invisible" });
  try {
    const confirmation = await signInWithPhoneNumber(auth, phoneNumber, verifier);
    return async (code) => {
      const { user } = await confirmation.confirm(code);
      const token = await user.getIdToken();
      await signOut(auth); // the portal session is the backend's cookie, not Firebase's
      return token;
    };
  } finally {
    verifier.clear();
  }
}
