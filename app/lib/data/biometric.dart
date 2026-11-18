import 'package:local_auth/local_auth.dart';

/// Asks the phone for a face or fingerprint match. False if it fails or isn't available.
Future<bool> confirmBiometric(String reason) async {
  try {
    return await LocalAuthentication().authenticate(localizedReason: reason);
  } catch (_) {
    return false;
  }
}
