/**
 * Google sign-in through Firebase Authentication (docs/api/mvp-contract.md, POST /v1/auth/google).
 * The Firebase web config is public by design; access is limited by Firebase's authorised domains.
 * The SDK is imported only when someone clicks "Continue with Google", so it never weighs on other pages.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

export function isGoogleConfigured(): boolean {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

/** Opens Google's sign-in popup and returns a Firebase ID token for the backend to verify. */
export async function getGoogleIdToken(): Promise<string> {
  const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(getAuth(app), provider);
  return result.user.getIdToken();
}
