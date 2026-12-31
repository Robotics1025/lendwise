import 'package:firebase_core/firebase_core.dart';

const _defaultFirebaseApiKey = 'AIzaSyB04S1euuwbFYVF-sMqho41ef-EHcXJGKk';
const _defaultFirebaseAppId = '1:500410976681:android:3013bfbcc7aee30dc61cb8';
const _defaultFirebaseSenderId = '500410976681';
const _defaultFirebaseProjectId = 'lend-514711';

const _apiKey = String.fromEnvironment(
  'FIREBASE_API_KEY',
  defaultValue: _defaultFirebaseApiKey,
);

/// True when this build has Firebase client options (defaults to LendWise's Firebase app).
const firebaseConfigured = _apiKey != '';

/// The Firebase client options (from --dart-define or LendWise defaults).
FirebaseOptions? get firebaseOptions => _apiKey.isEmpty
    ? null
    : const FirebaseOptions(
        apiKey: _apiKey,
        appId: String.fromEnvironment(
          'FIREBASE_APP_ID',
          defaultValue: _defaultFirebaseAppId,
        ),
        messagingSenderId: String.fromEnvironment(
          'FIREBASE_SENDER_ID',
          defaultValue: _defaultFirebaseSenderId,
        ),
        projectId: String.fromEnvironment(
          'FIREBASE_PROJECT_ID',
          defaultValue: _defaultFirebaseProjectId,
        ),
      );

/// Starts Firebase once. Phone sign-in and push notifications share it.
Future<void> ensureFirebase() async {
  if (Firebase.apps.isEmpty) {
    await Firebase.initializeApp(options: firebaseOptions);
  }
}
