import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/core/router/app_router.dart';
import 'package:lendwise_mobile/features/loan_application/loan_amount_screen.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

Map<String, dynamic> session({String role = 'borrower'}) => {
  'token': 'test-session-token',
  'me': {
    'id': 'test-user',
    'email': null,
    'display_name': 'Test Borrower',
    'roles': [role],
    'onboarding_completed': true,
    'profile': {'district': 'Kampala'},
    'identity_status': 'pending',
    'mobile_money_number': '+256700000000',
  },
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('unresolved command retains its key after app restart', () async {
    final keys = <String?>[];
    CreditApi createApi() => CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((request) async {
        keys.add(request.headers['Idempotency-Key']);
        return http.Response('{"detail":"Temporary failure"}', 503);
      }),
    );
    final first = AppState(api: createApi());
    first.api.token = 'same-session';
    await expectLater(
      first.api.request(
        'POST',
        '/v1/loan-applications',
        body: {'amount': '100000'},
        idempotent: true,
      ),
      throwsA(isA<ApiException>()),
    );
    final restarted = AppState(api: createApi());
    restarted.api.token = 'same-session';
    await expectLater(
      restarted.api.request(
        'POST',
        '/v1/loan-applications',
        body: {'amount': '100000'},
        idempotent: true,
      ),
      throwsA(isA<ApiException>()),
    );
    expect(keys[0], keys[1]);
  });

  test('failed authentication does not create a session', () async {
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient(
        (request) async =>
            http.Response('{"detail":"Invalid credentials"}', 401),
      ),
    );
    final state = AppState(api: api);
    await expectLater(
      state.signInWithPhone('bad-token', '9402'),
      throwsA(isA<ApiException>()),
    );
    expect(state.signedIn, false);
    expect(state.activeLoan, isNull);
  });

  test(
    'borrower login persists session and restores backend identity',
    () async {
      final api = CreditApi(
        baseUrl: 'https://api.example.test',
        client: MockClient((request) async {
          expect(request.url.path, '/v1/auth/phone');
          expect(jsonDecode(request.body), {
            'id_token': 'firebase-phone-token',
            'pin': '4071',
          });
          return http.Response(jsonEncode(session()), 200);
        }),
      );
      final state = AppState(api: api);
      await state.signInWithPhone('firebase-phone-token', '4071');
      expect(state.signedIn, true);
      expect(state.currentUser.fullName, 'Test Borrower');
      expect(state.currentUser.kycStatus.name, 'pending');
      expect(
        await state.storage.read(key: 'credit_session'),
        'test-session-token',
      );
    },
  );

  test('staff account cannot enter borrower app', () async {
    final state = AppState(
      api: CreditApi(
        baseUrl: 'https://api.example.test',
        client: MockClient(
          (request) async =>
              http.Response(jsonEncode(session(role: 'admin')), 200),
        ),
      ),
    );
    await expectLater(
      state.signInWithPhone('firebase-phone-token', '4071'),
      throwsA(isA<ApiException>()),
    );
    expect(state.signedIn, false);
  });

  test('retry keeps idempotency key and decimal strings', () async {
    final keys = <String?>[];
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((request) async {
        keys.add(request.headers['Idempotency-Key']);
        expect(jsonDecode(request.body)['amount'], '100000');
        return keys.length == 1
            ? http.Response('{"detail":"Retry"}', 503)
            : http.Response('{"id":"application-1"}', 201);
      }),
    );
    Future<dynamic> submit() => api.request(
      'POST',
      '/v1/loan-applications',
      body: {'amount': '100000'},
      idempotent: true,
    );
    await expectLater(submit(), throwsA(isA<ApiException>()));
    await submit();
    expect(keys.first, isNotNull);
    expect(keys[0], keys[1]);
  });

  test(
    'missing API configuration fails without fabricating a result',
    () async {
      final api = CreditApi(
        baseUrl: '',
        client: MockClient(
          (request) async => throw StateError('must not send'),
        ),
      );
      await expectLater(
        api.request('GET', '/v1/me'),
        throwsA(isA<ApiException>()),
      );
    },
  );

  test('expired saved session is cleared', () async {
    FlutterSecureStorage.setMockInitialValues({'credit_session': 'expired'});
    final state = AppState(
      api: CreditApi(
        baseUrl: 'https://api.example.test',
        client: MockClient(
          (request) async => http.Response('{"detail":"Expired"}', 401),
        ),
      ),
    );
    await state.restoreSession();
    expect(state.signedIn, false);
    expect(await state.storage.read(key: 'credit_session'), isNull);
  });

  test('unavailable payments never create a confirmed loan', () async {
    final state = AppState();
    await expectLater(
      state.confirmDisbursement(),
      throwsA(isA<ApiException>()),
    );
    await expectLater(state.makeRepayment(100), throwsA(isA<ApiException>()));
    expect(state.activeLoan, isNull);
  });

  testWidgets('amount screen shows the server total for the slider values', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2400);
    addTearDown(tester.view.reset);
    final quoted = <Map<String, dynamic>>[];
    final state = AppState(
      api: CreditApi(
        baseUrl: 'https://api.example.test',
        client: MockClient((request) async {
          return switch (request.url.path) {
            '/v1/me/borrowing-limit' => http.Response(
              '{"limit":"100000"}',
              200,
            ),
            '/v1/me/loan-applications' => http.Response(
              '{"items":[],"next_cursor":null}',
              200,
            ),
            '/v1/loan-products/published' => http.Response(
              jsonEncode([
                {
                  'product_id': 'quick',
                  'version': 1,
                  'currency': 'UGX',
                  'min_amount': '50000',
                  'max_amount': '2000000',
                  'term_unit': 'day',
                  'allowed_terms': [7, 14, 30],
                },
              ]),
              200,
            ),
            _ => () {
              quoted.add(jsonDecode(request.body) as Map<String, dynamic>);
              return http.Response(
                jsonEncode({
                  'amount_received': '100000',
                  'total_repayable': '102800',
                  'instalments': [],
                }),
                200,
              );
            }(),
          };
        }),
      ),
    );
    state.api.token = 'test-session-token';
    await tester.pumpWidget(
      MaterialApp(home: LoanAmountScreen(appState: state)),
    );
    await tester.pumpAndSettle();
    expect(quoted.single['amount'], '100000');
    expect(quoted.single['term'], 30);
    expect(find.text('UGX 102,800'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('unauthenticated deep link redirects to sign in', (tester) async {
    final router = AppRouter.createRouter(AppState());
    router.go('/dashboard/home');
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
    expect(router.routeInformationProvider.value.uri.path, '/auth/login');
    await tester.pumpWidget(const SizedBox());
    router.dispose();
  });
}
