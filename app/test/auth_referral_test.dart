import 'dart:convert';
import 'dart:io';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/api/backend.dart';
import 'package:lendwise_mobile/api/credit_api.dart';
import 'package:lendwise_mobile/api/phone_auth.dart';
import 'package:lendwise_mobile/api/sync.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/screens/auth/phone_screen.dart';
import 'package:lendwise_mobile/screens/auth/referral_screen.dart';

class _NoopPhoneAuth implements PhoneAuthentication {
  @override
  Future<String> confirm(String verificationId, String code) async => '';

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {}
}

Backend _mockBackend(Future<http.Response> Function(http.Request req) handler) {
  final api = CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient(handler),
  )
    ..token = 'tok-test'
    ..account = 'acc-1';
  return Backend(api: api, phone: _NoopPhoneAuth());
}

Widget _wrap(Widget child) => MaterialApp(
  theme: lwTheme(Brightness.light),
  home: child,
);

void main() {
  setUpAll(() async {
    final font = FontLoader('DM Sans')
      ..addFont(
        Future.value(
          ByteData.sublistView(File('assets/fonts/DMSans.ttf').readAsBytesSync()),
        ),
      );
    await font.load();
  });

  group('AuthFlow.setDigits', () {
    test('strips leading 0 and +256 / 256 prefixes to 9 digits after +256', () {
      for (final input in [
        '0701648706',
        '+256701648706',
        '256 701 648 706',
        '701648706',
      ]) {
        final flow = AuthFlow(DevAuthGateway())..setDigits(input);
        expect(flow.digits, '701648706', reason: 'input=$input');
        expect(flow.phone, '+256701648706', reason: 'input=$input');
        expect(flow.spaced, '701 648 706', reason: 'input=$input');
        expect(flow.phoneComplete, isTrue, reason: 'input=$input');
      }
    });

    test('rejects numbers that do not start with 7', () {
      final flow = AuthFlow(DevAuthGateway())..setDigits('812345678');
      expect(flow.phoneComplete, isFalse);
    });

    test('strips lone leading 0 immediately', () {
      final flow = AuthFlow(DevAuthGateway())..setDigits('0');
      expect(flow.digits, '');
      expect(flow.phoneComplete, isFalse);
    });
  });

  testWidgets('PhoneScreen.signUp gates Continue on Terms acceptance, not marketing', (t) async {
    var continued = 0;
    var termsOpened = 0;
    final flow = AuthFlow(DevAuthGateway())..setDigits('0701648706');
    await t.pumpWidget(
      _wrap(
        PhoneScreen.signUp(
          flow: flow,
          onContinue: () => continued++,
          onReferral: () {},
          onTerms: () => termsOpened++,
          onPrivacy: () {},
        ),
      ),
    );
    await t.pumpAndSettle();

    // Still disabled without Terms acceptance.
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    expect(continued, 0);

    // Tapping the Terms checkbox (left of the text) accepts Terms without opening the page.
    final termsText = find.textContaining('I agree to LendWise', findRichText: true);
    await t.tapAt(t.getTopLeft(termsText) + const Offset(-24, 10));
    await t.pumpAndSettle();
    expect(flow.termsAccepted, isTrue);
    expect(flow.marketingConsent, isFalse);
    expect(termsOpened, 0);

    // Tapping the underlined link opens Terms without toggling acceptance off.
    final para = t.renderObject<RenderParagraph>(termsText);
    TapGestureRecognizer? termsRecognizer;
    para.text.visitChildren((span) {
      if (span is TextSpan && span.text == 'Terms of Service') {
        termsRecognizer = span.recognizer as TapGestureRecognizer?;
        return false;
      }
      return true;
    });
    expect(termsRecognizer, isNotNull);
    termsRecognizer!.onTap!();
    await t.pumpAndSettle();
    expect(termsOpened, 1);
    expect(flow.termsAccepted, isTrue);

    await t.tap(find.text('Continue'));
    await t.pump(const Duration(milliseconds: 250));
    await t.pumpAndSettle();
    expect(continued, 1);
  });

  testWidgets('ReferralScreen validates min length and normalizes phone codes', (t) async {
    final flow = AuthFlow(DevAuthGateway());
    var done = 0;
    await t.pumpWidget(_wrap(ReferralScreen(flow: flow, onDone: () => done++)));
    await t.pumpAndSettle();

    expect(find.text('Skip for now'), findsOneWidget);

    await t.enterText(find.byType(TextField), 'AB');
    await t.pumpAndSettle();
    expect(find.text('Invite code must be at least 3 characters.'), findsOneWidget);
    await t.tap(find.text('Apply code'));
    await t.pumpAndSettle();
    expect(done, 0);
    expect(flow.referralCode, isNull);

    await t.enterText(find.byType(TextField), 'lw7k4m9p');
    await t.pumpAndSettle();
    await t.tap(find.text('Apply code'));
    await t.pumpAndSettle();
    expect(done, 1);
    expect(flow.referralCode, 'LW-7K4M9P');
  });

  test('Session.update never exposes phone number as referralCode', () {
    final session = Session();
    session.update(phone: '+256701648706');
    expect(session.referralCode, '');

    session.update(referralCode: 'LW-7K4M9P');
    expect(session.referralCode, 'LW-7K4M9P');

    session.signOut();
    expect(session.referralCode, '');
  });

  test('syncSession sets referralCode from /v1/me/referrals and routes referral_joined', () async {
    final session = Session();
    final backend = _mockBackend((req) async {
      return switch (req.url.path) {
        '/v1/me' => http.Response(
          jsonEncode({
            'id': 'acc-1',
            'phone_number': '+256701648706',
            'identity_status': 'not_started',
          }),
          200,
        ),
        '/v1/me/referrals' => http.Response(
          jsonEncode({'invite_code': 'LW-7K4M9P', 'signed_up': 1, 'verified': 0, 'friends': []}),
          200,
        ),
        '/v1/me/loan-applications' => http.Response(jsonEncode({'items': []}), 200),
        '/v1/me/loans' => http.Response(jsonEncode([]), 200),
        '/v1/me/notifications' => http.Response(
          jsonEncode({
            'items': [
              {
                'id': 'n-1',
                'kind': 'referral_joined',
                'title': 'Friend joined',
                'body': 'Someone used your code',
                'created_at': '2026-12-29T10:00:00Z',
                'read_at': null,
              },
            ],
          }),
          200,
        ),
        _ => http.Response('{}', 200),
      };
    });

    await syncSession(session, backend);
    expect(session.referralCode, 'LW-7K4M9P');
    expect(session.notices, hasLength(1));
    expect(session.notices.first.route, '/account/invite');
  });

  test('syncSession leaves referralCode empty when /v1/me/referrals fails', () async {
    final session = Session();
    final backend = _mockBackend((req) async {
      return switch (req.url.path) {
        '/v1/me' => http.Response(
          jsonEncode({
            'id': 'acc-1',
            'phone_number': '+256701648706',
            'identity_status': 'not_started',
          }),
          200,
        ),
        '/v1/me/referrals' => http.Response('{"detail":"error"}', 500),
        '/v1/me/loan-applications' => http.Response(jsonEncode({'items': []}), 200),
        '/v1/me/loans' => http.Response(jsonEncode([]), 200),
        '/v1/me/notifications' => http.Response(jsonEncode({'items': []}), 200),
        _ => http.Response('{}', 200),
      };
    });

    await syncSession(session, backend);
    expect(session.referralCode, '');
  });
}
