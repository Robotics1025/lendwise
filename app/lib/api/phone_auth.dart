import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

import 'credit_api.dart';
import 'firebase_setup.dart';

/// A send failure with a message the borrower can act on.
class PhoneSendError implements Exception {
  final String message;
  const PhoneSendError(this.message);
  @override
  String toString() => message;
}

/// Plain words for Firebase's phone sign-in error codes.
String phoneErrorMessage(String code) => switch (code) {
  'too-many-requests' => 'Too many codes were asked for on this phone. Wait about an hour, then try again.',
  'quota-exceeded' =>
    'We are sending too many codes right now. Try again in a few minutes.',
  'invalid-phone-number' =>
    'That phone number is not valid. Check it and try again.',
  'network-request-failed' => 'No internet connection. Connect and try again.',
  // A copy installed outside the Play Store cannot pass Play Integrity, so Firebase
  // opens a short "I'm not a robot" page instead. Closing it ends here.
  'web-context-cancelled' ||
  'missing-client-identifier' ||
  'invalid-app-credential' => "We couldn't finish the security check. Tap Continue again and complete the check page that opens.",
  'app-not-authorized' =>
    "This copy of the app can't send codes yet. Update the app and try again.",
  _ => "We couldn't send the SMS. Check the number and your connection, then try again.",
};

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

PhoneAuthentication defaultPhoneAuthentication([CreditApi? api]) => fakeSmsEnabled
    ? FakePhoneAuthentication()
    : ServerPhoneAuthentication(api ?? CreditApi(), FirebasePhoneAuthentication());

/// Codes texted by the LendWise API through Africa's Talking (ADR 0034). While the server has
/// no SMS provider it answers `sms_unavailable`, and sign-in falls back to Firebase.
class ServerPhoneAuthentication implements PhoneAuthentication {
  ServerPhoneAuthentication(this._api, this._fallback);

  final CreditApi _api;
  final PhoneAuthentication _fallback;
  static const _serverId = 'server-sms:';
  String _number = '';

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    final e164 = number.startsWith('+') ? number : '+$number';
    try {
      await _api.request('POST', '/v1/auth/phone/code', body: {'phone': e164});
      _number = e164;
      codeSent('$_serverId$e164');
    } on ApiException catch (e) {
      if (e.code == 'sms_unavailable' || e.status == 404) {
        return _fallback.send(
          number: number,
          codeSent: codeSent,
          completed: completed,
          failed: failed,
        );
      }
      failed(PhoneSendError(e.message));
    } catch (e) {
      failed(e);
    }
  }

  @override
  Future<String> confirm(String verificationId, String code) async {
    if (!verificationId.startsWith(_serverId)) {
      return _fallback.confirm(verificationId, code);
    }
    final phone = verificationId.substring(_serverId.length);
    final answer = await _api.request(
      'POST',
      '/v1/auth/phone/code/verify',
      body: {'phone': phone.isEmpty ? _number : phone, 'code': code},
    );
    return (answer as Map<String, dynamic>)['id_token'] as String;
  }
}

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

  /// Firebase keeps a verification open per number for [_timeout]; asking again for the same
  /// number in that time sends no new SMS unless the resend token from the last send is passed.
  /// Kept for the whole process, so signing out and back in still gets a fresh code.
  static final Map<String, int> _resendTokens = {};
  static const _timeout = Duration(seconds: 60);

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    await ensureFirebase();
    final e164 = number.startsWith('+') ? number : '+$number';
    await FirebaseAuth.instance.verifyPhoneNumber(
      phoneNumber: e164,
      timeout: _timeout,
      forceResendingToken: _resendTokens[e164],
      verificationCompleted: (credential) async {
        try {
          completed(await _token(credential));
        } catch (error) {
          failed(error);
        }
      },
      verificationFailed: (error) {
        debugPrint(
          'LendWise phone sign-in failed: ${error.code} ${error.message}',
        );
        failed(PhoneSendError(phoneErrorMessage(error.code)));
      },
      codeSent: (verificationId, resendToken) {
        if (resendToken != null) _resendTokens[e164] = resendToken;
        codeSent(verificationId);
      },
      codeAutoRetrievalTimeout: (_) {},
    );
  }
}
