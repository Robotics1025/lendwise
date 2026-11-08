import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

const _apiKey = String.fromEnvironment('FIREBASE_API_KEY');

abstract interface class PhoneAuthentication {
  Future<String> confirm(String verificationId, String code);
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  });
}

/// True only in a debug build made with --dart-define=FAKE_SMS=true.
const fakeSmsEnabled = kDebugMode && bool.fromEnvironment('FAKE_SMS');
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
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(
        options: _apiKey.isEmpty
            ? null
            : const FirebaseOptions(
                apiKey: _apiKey,
                appId: String.fromEnvironment('FIREBASE_APP_ID'),
                messagingSenderId: String.fromEnvironment('FIREBASE_SENDER_ID'),
                projectId: String.fromEnvironment('FIREBASE_PROJECT_ID'),
              ),
      );
    }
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
