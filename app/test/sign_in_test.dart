import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/data/phone_auth.dart';
import 'package:lendwise_mobile/logic/sign_in_flow.dart';
import 'package:lendwise_mobile/providers/app_state.dart';
import 'package:lendwise_mobile/ui/auth/code_page.dart';
import 'package:lendwise_mobile/ui/auth/phone_page.dart';
import 'package:lendwise_mobile/ui/auth/pin_page.dart';
import 'package:lendwise_mobile/ui/design/theme.dart';

import 'support/fake_backend.dart';

GoRouter _router(AppState state, SignInFlow flow) => GoRouter(
  initialLocation: '/auth/phone',
  routes: [
    GoRoute(
      path: '/auth/phone',
      builder: (_, _) => PhonePage(appState: state, flow: flow),
    ),
    GoRoute(
      path: '/auth/code',
      builder: (_, _) => CodePage(appState: state, flow: flow),
    ),
    GoRoute(
      path: '/auth/pin',
      builder: (_, _) => PinPage(appState: state, flow: flow),
    ),
    GoRoute(path: '/home', builder: (_, _) => const Text('at home')),
  ],
);

Future<void> _tapKeys(WidgetTester tester, String digits) async {
  for (final d in digits.split('')) {
    await tester.tap(find.byKey(ValueKey('key-$d')));
    await tester.pump();
  }
  await settle(tester);
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  Future<(FakeBackend, AppState)> start(
    WidgetTester tester, {
    required bool pinSet,
  }) async {
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final backend = FakeBackend()
      ..json('POST /v1/auth/phone/status', {'pin_set': pinSet})
      ..on('POST /v1/auth/phone', (request) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        if (body['pin'] != '4826') {
          throw StateError('wrong pin');
        }
        return {'token': 'session', 'me': me()};
      });
    final state = backend.state();
    final flow = SignInFlow(FakePhoneAuthentication());
    await tester.pumpWidget(
      MaterialApp.router(
        theme: lendwiseTheme(),
        routerConfig: _router(state, flow),
      ),
    );
    await settle(tester);
    return (backend, state);
  }

  testWidgets('a new borrower types the number, the code and a PIN twice', (
    tester,
  ) async {
    final (backend, _) = await start(tester, pinSet: false);
    expect(find.text('Enter your phone number'), findsOneWidget);
    await tester.enterText(
      find.byKey(const ValueKey('phone-number')),
      '0701648706',
    );
    await settle(tester);
    await tester.tap(find.text('Continue'));
    await settle(tester);

    expect(find.text('Confirm your phone'), findsOneWidget);
    expect(find.text('Enter the code sent to 070-164-8706'), findsOneWidget);
    await _tapKeys(tester, fakeSmsCode);

    expect(find.text('Create your PIN'), findsOneWidget);
    await _tapKeys(tester, '4826');
    expect(find.text('Enter it again'), findsOneWidget);
    await _tapKeys(tester, '4826');

    expect(find.text('at home'), findsOneWidget);
    final sent = backend.requests.lastWhere(
      (r) => r.url.path == '/v1/auth/phone',
    );
    expect((jsonDecode(sent.body) as Map)['pin'], '4826');
  });

  testWidgets('two different PINs start the PIN again', (tester) async {
    await start(tester, pinSet: false);
    await tester.enterText(
      find.byKey(const ValueKey('phone-number')),
      '0701648706',
    );
    await settle(tester);
    await tester.tap(find.text('Continue'));
    await settle(tester);
    await _tapKeys(tester, fakeSmsCode);
    await _tapKeys(tester, '4826');
    await _tapKeys(tester, '1357');
    expect(
      find.text('The two PINs did not match. Start again.'),
      findsOneWidget,
    );
    expect(find.text('Create your PIN'), findsOneWidget);
  });

  testWidgets('a returning borrower enters their PIN and can reset it', (
    tester,
  ) async {
    await start(tester, pinSet: true);
    await tester.enterText(
      find.byKey(const ValueKey('phone-number')),
      '0701648706',
    );
    await settle(tester);
    await tester.tap(find.text('Continue'));
    await settle(tester);
    await _tapKeys(tester, fakeSmsCode);
    expect(find.text('Enter your PIN'), findsOneWidget);
    expect(find.text('Forgot PIN?'), findsOneWidget);
    await _tapKeys(tester, '4826');
    expect(find.text('at home'), findsOneWidget);
  });

  testWidgets('an invalid number keeps Continue grey and explains', (
    tester,
  ) async {
    await start(tester, pinSet: false);
    await tester.enterText(
      find.byKey(const ValueKey('phone-number')),
      '0612345678',
    );
    await settle(tester);
    expect(find.textContaining('Uganda mobile number'), findsOneWidget);
    await tester.tap(find.text('Continue'));
    await settle(tester);
    expect(find.text('Confirm your phone'), findsNothing);
  });

  testWidgets(
    'Forgot PIN asks for the NIN only when the account has a verified ID',
    (tester) async {
      final (backend, _) = await start(tester, pinSet: true);
      backend.on('POST /v1/auth/phone/reset-pin', (request) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        if (body['national_id'] != 'CM12345678ABCD') {
          return http.Response(
            jsonEncode({'error': 'identity_mismatch', 'detail': 'no match'}),
            409,
          );
        }
        return {'token': 'session', 'me': me()};
      });
      await tester.enterText(
        find.byKey(const ValueKey('phone-number')),
        '0701648706',
      );
      await settle(tester);
      await tester.tap(find.text('Continue'));
      await settle(tester);
      await _tapKeys(tester, fakeSmsCode);
      await tester.tap(find.text('Forgot PIN?'));
      await settle(tester);
      await _tapKeys(tester, fakeSmsCode);

      // No NIN first: straight to the new PIN.
      expect(find.text('Choose a new PIN'), findsOneWidget);
      await _tapKeys(tester, '4826');
      await _tapKeys(tester, '4826');

      // The account has a verified ID, so now the NIN is asked.
      expect(find.text('Confirm it is you'), findsOneWidget);
      await tester.enterText(
        find.byKey(const ValueKey('nin')),
        'CM12345678ABCD',
      );
      await settle(tester);
      await tester.tap(find.text('Set my new PIN'));
      await settle(tester);
      expect(find.text('at home'), findsOneWidget);
    },
  );
}
