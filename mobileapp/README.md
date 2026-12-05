# Credit App

Flutter borrower client for the lending FastAPI backend. The current branch contains both
the connected screens and older, unrouted visual prototypes.

## Run

```sh
flutter pub get
flutter run --dart-define=API_BASE_URL=https://your-lending-api
```

Use a reachable HTTPS API address, without `/v1` at the end. No production endpoint or
credentials are bundled. Missing configuration displays an error instead of demo success.
For an Android emulator, the host loopback address is `10.0.2.2`, not `localhost`;
Android release networking requires HTTPS. Backend setup is in `../backend/README.md`.

## Flow

Animated splash restores the encrypted session, then opens onboarding or the account.
Email sign-up → six-digit email verification → password → profile and explicit consents →
National ID upload and staff review → application with a backend quote → staff decision →
offer review and explicit acceptance. Existing borrowers can sign in or reset a password.

The home header and borrowing limit remain fixed while the lower content scrolls.
Android and iOS display `Credit App`. Launcher icons use the existing bundled Cool Credit logo;
the precise replacement artwork is still awaiting clarification.

## Connection boundaries

- Connected: email accounts, secure session storage, password recovery, profile onboarding,
  identity document uploads, status refresh, borrowing limits, published products, quotes,
  application submission/listing and offer acceptance.
- Money values in the connected loan flow remain decimal strings supplied by the backend.
- Financial retries reuse an idempotency key. Unresolved command keys are kept in encrypted
  storage across app restarts and removed after a successful response.
- Google sign-in exchanges a Firebase ID token for a lending-backend borrower session.
  Apple sign-in remains unavailable.
- Native SMS verification confirms ownership of the onboarding number. It is not phone-only
  login, MFA, KYC approval, or evidence of mobile-money account ownership. Updating the number
  clears its verification. SMS remains optional; no eligibility policy is changed.
- Disbursement, active-loan servicing and repayment APIs do not exist in the current backend.
  Their old prototype routes are disabled and no payment success is fabricated.
- Application history supports cursor-based pagination.
- Biometric unlock is explicitly disabled until native authentication is implemented.
- Pilot consent wording is draft. Real legal notices, lending policies and release require
  human approval under the root engineering contract.

## Checks

### Firebase setup (required before live Google/SMS testing)

The backend and borrower-web environment files identify Firebase project `lendwise-65243`.
The mobile native configuration is still missing, and the Firebase CLI login needs
reauthentication. Do not reuse another project's credentials. Before live testing:

1. Register Android package `com.lendwise.lendwise_mobile` and the intended iOS bundle ID.
2. Run FlutterFire configuration for that project and install its native configuration
   (`google-services.json` with the Google Services Gradle plugin; iOS plist and URL schemes).
   The adapters initialize Firebase lazily so email sign-in still works without Firebase.
3. Configure the Google web OAuth client ID using `--dart-define=GOOGLE_SERVER_CLIENT_ID=...`
   when it is not supplied by native configuration. Register signing SHA fingerprints for
   debug, release and Play App Signing as appropriate; never ship debug signing in production.
4. Enable Google and Phone providers with owner approval. Configure SMS regions, quotas,
   billing alerts and test phone numbers. Do not disable app verification for releases.
5. Set backend `FIREBASE_PROJECT_ID` to the same project and apply Alembic migration `0013`
   to the approved development database. Deployment/production migration needs approval.
6. On a device, test Google success/cancellation, SMS manual/automatic verification, wrong
   and expired codes, mismatched profile number, resend throttling and network failures.

`GET /v1/me/phone-verification` returns the authenticated borrower's verified number and UTC
timestamp (both null until verified). `POST` accepts `{ "id_token": "..." }`; the backend
checks Firebase signature, project, phone provider, and authentication within five minutes,
then matches the phone against onboarding. It does not trust a client-supplied number or flag.
Firebase proofs are not saved as lending sessions. The SMS consent text is draft and requires
human review before release. Flutter Web SMS is not implemented in this native phone flow.

Provider setup reference: [Firebase phone authentication](https://firebase.google.com/docs/auth/flutter/phone-auth)
and [Google authentication](https://firebase.google.com/docs/auth/flutter/federated-auth).

### Local checks

```sh
flutter analyze
flutter test
flutter build apk --debug
dart run tool/check_api.dart http://127.0.0.1:8019
dart run flutter_launcher_icons
```

`tool/check_api.dart` only checks health, reads published products and requests a nonbinding
quote. It does not create accounts, applications or transfers. Unit/widget tests use a fake
HTTP transport and fake secure storage; they do not prove device or live-provider behavior.
