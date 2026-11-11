import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

import 'firebase_setup.dart';

abstract interface class PhoneAuthentication {
  Future<String> confirm(String verificationId, String code);
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  });
}

/// Test builds (debug or profile) made with --dart-define=FAKE_SMS=true. Never in a release
/// build, so a shipped app always needs a real SMS.
const fakeSmsEnabled = !kReleaseMode && bool.fromEnvironment('FAKE_SMS');
const fakeSmsCode = '123456';

/// Sends nothing. Any number works with [fakeSmsCode]; the dev API must run LENDING_FAKE_SMS=1.
class FakePhoneAuthentication implements PhoneAuthentication {
  String _number = '';

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    _number = number;
    codeSent('fake-verification');
  }

  @override
  Future<String> confirm(String verificationId, String code) async {
    if (code != fakeSmsCode) throw StateError('Wrong code');
    return 'dev-sms:$_number';
  }
}

PhoneAuthentication defaultPhoneAuthentication() =>
    fakeSmsEnabled ? FakePhoneAuthentication() : FirebasePhoneAuthentication();

class FirebasePhoneAuthentication implements PhoneAuthentication {
  @override
  Future<String> confirm(String verificationId, String code) => _token(
    PhoneAuthProvider.credential(verificationId: verificationId, smsCode: code),
  );

  Future<String> _token(PhoneAuthCredential credential) async {
    final auth = FirebaseAuth.instance;
    try {
      final result = await auth.signInWithCredential(credential);
      final token = await result.user?.getIdToken(true);
      if (token == null) {
        throw StateError('Phone verification did not complete.');
      }
      return token;
    } finally {
      await auth.signOut();
    }
  }

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    await ensureFirebase();
    await FirebaseAuth.instance.verifyPhoneNumber(
      phoneNumber: number.startsWith('+') ? number : '+$number',
      timeout: const Duration(seconds: 60),
      verificationCompleted: (credential) async {
        try {
          completed(await _token(credential));
        } catch (error) {
          failed(error);
        }
      },
      verificationFailed: failed,
      codeSent: (verificationId, resendToken) => codeSent(verificationId),
      codeAutoRetrievalTimeout: (_) {},
    );
  }
}
