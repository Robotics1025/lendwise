import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/data/phone_auth.dart';
import 'package:lendwise_mobile/features/auth/sms_code.dart';

class _FailingPhone implements PhoneAuthentication {
  final Object error;
  _FailingPhone(this.error);

  @override
  Future<String> confirm(String verificationId, String code) async => '';

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async => failed(error);
}

void main() {
  test('a send failure shows the reason Firebase gave', () async {
    String? shown;
    await SmsCode(
      phone: _FailingPhone(
        PhoneSendError(phoneErrorMessage('too-many-requests')),
      ),
      onProof: (_) {},
      onSent: () {},
      onError: (m) => shown = m,
    ).send('+256772123456');
    expect(shown, contains('Too many codes'));
  });

  test('an unknown failure keeps the general message', () async {
    String? shown;
    await SmsCode(
      phone: _FailingPhone(StateError('boom')),
      onProof: (_) {},
      onSent: () {},
      onError: (m) => shown = m,
    ).send('+256772123456');
    expect(shown, contains("couldn't send the SMS"));
  });

  test('every known Firebase code has plain words', () {
    for (final code in [
      'quota-exceeded',
      'invalid-phone-number',
      'network-request-failed',
      'app-not-authorized',
    ]) {
      expect(
        phoneErrorMessage(code),
        isNot(contains("couldn't send the SMS")),
        reason: code,
      );
    }
  });
}
