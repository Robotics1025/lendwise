import 'package:local_auth/local_auth.dart';

/// True when this phone has a fingerprint (or face) enrolled that apps may use.
Future<bool> biometricAvailable() async {
  try {
    final auth = LocalAuthentication();
    if (!await auth.isDeviceSupported() || !await auth.canCheckBiometrics) return false;
    return (await auth.getAvailableBiometrics()).isNotEmpty;
  } catch (_) {
    return false;
  }
}

/// Shows the phone's own fingerprint prompt. False if it fails or isn't available.
Future<bool> confirmBiometric(String reason) async {
  try {
    return await LocalAuthentication().authenticate(
      localizedReason: reason,
      biometricOnly: true,
    );
  } catch (_) {
    return false;
  }
}
