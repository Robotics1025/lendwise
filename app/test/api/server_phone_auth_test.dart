import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/api/backend.dart';
import 'package:lendwise_mobile/api/credit_api.dart';
import 'package:lendwise_mobile/api/firebase_setup.dart';
import 'package:lendwise_mobile/api/phone_auth.dart';

class _Fallback implements PhoneAuthentication {
  bool used = false;
  @override
  Future<String> confirm(String verificationId, String code) async => 'firebase-token';
  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    used = true;
    codeSent('firebase-id');
  }
}

void main() {
  test('server codes: send then confirm returns the phone token', () async {
    final calls = <String>[];
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((req) async {
        calls.add('${req.url.path} ${req.body}');
        if (req.url.path.endsWith('/code')) {
          return http.Response(jsonEncode({'phone': '+256700000888'}), 202);
        }
        return http.Response(jsonEncode({'id_token': 'otp1.x'}), 200);
      }),
    );
    final fallback = _Fallback();
    final auth = ServerPhoneAuthentication(api, fallback);
    String? id;
    await auth.send(number: '256700000888', codeSent: (v) => id = v, completed: (_) {}, failed: (e) => fail('$e'));
    expect(fallback.used, isFalse);
    expect(await auth.confirm(id!, '135790'), 'otp1.x');
    expect(calls.last, contains('"code":"135790"'));
  });

  test('falls back to Firebase while the server has no SMS provider', () async {
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((_) async => http.Response(jsonEncode({'error': 'sms_unavailable', 'detail': 'x'}), 503)),
    );
    final fallback = _Fallback();
    final auth = ServerPhoneAuthentication(api, fallback);
    String? id;
    await auth.send(number: '256700000888', codeSent: (v) => id = v, completed: (_) {}, failed: (e) => fail('$e'));
    expect(fallback.used, isTrue);
    expect(await auth.confirm(id!, '123456'), 'firebase-token');
  });

  test('too many codes is shown to the borrower', () async {
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((_) async => http.Response(jsonEncode({'error': 'too_many_codes', 'detail': 'x'}), 429)),
    );
    Object? error;
    await ServerPhoneAuthentication(api, _Fallback()).send(number: '256700000888', codeSent: (_) {}, completed: (_) {}, failed: (e) => error = e);
    expect(error, isA<PhoneSendError>());
  });

  test('defaults connect to LendWise API and Firebase without dart-define flags', () {
    expect(CreditApi().baseUrl, 'https://api.lendwise.goodisonparkservices.com');
    expect(backendConfigured, isTrue);
    expect(firebaseConfigured, isTrue);
    expect(firebaseOptions?.projectId, 'lend-514711');
  });
}
