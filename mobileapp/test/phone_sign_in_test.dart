import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/core/theme/app_theme.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/data/phone_auth.dart';
import 'package:lendwise_mobile/features/auth/get_started_screen.dart';
import 'package:lendwise_mobile/features/auth/phone_sign_in_screen.dart';
import 'package:lendwise_mobile/features/auth/sms_code.dart';
import 'package:lendwise_mobile/features/auth/welcome_screen.dart';
import 'package:lendwise_mobile/features/dashboard/home_screen.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'widget_test.dart' show session;

class RecordingPhone implements PhoneAuthentication {
  String? number;

  @override
  Future<String> confirm(String verificationId, String code) async {
    expect(code, '123456');
    return 'firebase-phone-token';
  }

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    this.number = number;
    codeSent('verification-id');
  }
}

AppState stateWith(MockClientHandler handler) => AppState(
  api: CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient(handler),
  ),
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('phone numbers normalise to Uganda international format', () {
    expect(internationalPhone('0772 123456'), '+256772123456');
    expect(internationalPhone('256772123456'), '+256772123456');
    expect(internationalPhone('077-212-3456'), '+256772123456');
    expect(internationalPhone('0412123456'), isNull);
  });

  test('fake SMS needs the right code and proves the number', () async {
    final fake = FakePhoneAuthentication();
    var verification = '';
    await fake.send(
      number: '+256772123456',
      codeSent: (id) => verification = id,
      completed: (_) {},
      failed: (_) {},
    );
    await expectLater(fake.confirm(verification, '000000'), throwsStateError);
    expect(
      await fake.confirm(verification, fakeSmsCode),
      'dev-sms:+256772123456',
    );
  });

  test('fake SMS is off unless the build asks for it', () {
    expect(fakeSmsEnabled, false);
    expect(defaultPhoneAuthentication(), isA<FirebasePhoneAuthentication>());
  });

  for (final (name, theme) in [
    ('light', AppTheme.lightTheme),
    ('dark', AppTheme.darkTheme),
  ]) {
    testWidgets('number and SMS code sign the borrower in ($name)', (
      tester,
    ) async {
      final bodies = <Object?>[];
      final paths = <String>[];
      final state = stateWith((request) async {
        paths.add(request.url.path);
        bodies.add(jsonDecode(request.body));
        return http.Response(jsonEncode(session()), 200);
      });
      final phone = RecordingPhone();
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: PhoneSignInScreen(appState: state, phoneAuthentication: phone),
        ),
      );
      state.referralCode = 'AB-123';
      final button = find.widgetWithText(FilledButton, 'Continue');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await tester.enterText(find.byType(TextField), '0772123456');
      await tester.pump();
      expect(find.text('077-212-3456'), findsWidgets);
      expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
      await tester.tap(button);
      await tester.pump();
      expect(phone.number, '+256772123456');
      expect(find.text('Confirm your phone'), findsOneWidget);
      expect(find.textContaining('Resend (00:'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(paths.single, '/v1/auth/phone');
      expect(bodies.single, {
        'id_token': 'firebase-phone-token',
        'referral_code': 'AB-123',
      });
      expect(state.signedIn, true);
    });
  }

  testWidgets('get started leads to the phone number', (tester) async {
    final router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const GetStartedScreen()),
        GoRoute(path: '/auth/login', builder: (_, _) => const Text('phone')),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.tap(find.text('REGISTER NOW'));
    await tester.pumpAndSettle();
    expect(find.text('phone'), findsOneWidget);
  });

  testWidgets('a denied location still reaches home, once', (tester) async {
    final state = stateWith((request) async => http.Response('[]', 200));
    state.api.token = 'test-session-token';
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              WelcomeScreen(appState: state, locate: () async => null),
        ),
        GoRoute(path: '/dashboard/home', builder: (_, _) => const Text('home')),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
    expect(find.text('Phone registered'), findsOneWidget);
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Location permission'), findsOneWidget);
    await tester.tap(find.text('Allow'));
    await tester.pumpAndSettle();
    expect(find.text('home'), findsOneWidget);
    expect(await state.welcomeSeen, true);
  });

  testWidgets('home works before any account setup', (tester) async {
    final state = stateWith(
      (request) async => http.Response(
        jsonEncode([
          {'max_amount': '2000000'},
        ]),
        200,
      ),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: HomeScreen(appState: state)),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.text('Up to UGX 2,000,000 after you complete your account setup!'),
      findsOneWidget,
    );
  });
}
