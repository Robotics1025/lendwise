import 'package:firebase_core/firebase_core.dart';

const _apiKey = String.fromEnvironment('FIREBASE_API_KEY');

/// True when this build was given Firebase options with --dart-define.
const firebaseConfigured = _apiKey != '';

/// The options from --dart-define, or null to fall back to google-services.json.
FirebaseOptions? get firebaseOptions => _apiKey.isEmpty
    ? null
    : const FirebaseOptions(
        apiKey: _apiKey,
        appId: String.fromEnvironment('FIREBASE_APP_ID'),
        messagingSenderId: String.fromEnvironment('FIREBASE_SENDER_ID'),
        projectId: String.fromEnvironment('FIREBASE_PROJECT_ID'),
      );

/// Starts Firebase once. Phone sign-in and push notifications share it.
Future<void> ensureFirebase() async {
  if (Firebase.apps.isEmpty) {
    await Firebase.initializeApp(options: firebaseOptions);
  }
}
