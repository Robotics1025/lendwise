import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/core/theme/app_theme.dart';
import 'package:lendwise_mobile/data/avatar_store.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/data/push_messaging.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

/// A pretend lending API. Routes are 'METHOD /path' (query string excluded).
/// Unknown routes answer 404, like endpoints that have not shipped yet.
class FakeBackend {
  final Map<String, Object? Function(http.Request request)> routes = {};
  final List<http.Request> requests = [];

  void on(String route, Object? Function(http.Request request) answer) =>
      routes[route] = answer;

  void json(String route, Object? body) => on(route, (_) => body);

  Iterable<String> get calls =>
      requests.map((r) => '${r.method} ${r.url.path}');

  CreditApi api() => CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient((request) async {
      requests.add(request);
      final answer = routes['${request.method} ${request.url.path}'];
      if (answer == null) {
        return http.Response('{"detail":"Not Found"}', 404);
      }
      final body = answer(request);
      if (body is http.Response) return body;
      return http.Response(jsonEncode(body), 200);
    }),
  );

  AppState state({PushMessaging push = const NoPushMessaging()}) {
    final state = AppState(api: api(), push: push);
    state.api.token = 'test-session-token';
    // Real file I/O never completes inside a widget test's fake clock.
    state.avatars = AvatarStore(
      state.api,
      state.storage,
      cache: MemoryAvatarCache(),
    );
    return state;
  }
}

Map<String, dynamic> me({String identity = 'verified'}) => {
  'id': 'borrower-1',
  'email': null,
  'display_name': 'Test Borrower',
  'roles': ['borrower'],
  'onboarding_completed': true,
  'profile': {'district': 'Kampala'},
  'identity_status': identity,
  'mobile_money_number': '+256700000000',
  'phone_number': '+256700000000',
};

/// Signs [state] in as a borrower with the given identity status.
Future<void> signIn(
  FakeBackend backend,
  AppState state, {
  String identity = 'verified',
}) async {
  backend.json('GET /v1/me', me(identity: identity));
  await state.refreshAccount();
}

Map<String, dynamic> loan({
  String id = 'loan-1',
  String status = 'active',
  int daysOverdue = 0,
  String balance = '110000',
  List<Map<String, dynamic>> payments = const [],
}) => {
  'id': id,
  'status': status,
  'currency': 'UGX',
  'principal': '100000',
  'amount_received': '95000',
  'fees': '5000',
  'total_interest': '10000',
  'total_repayable': '110000',
  'paid': '${110000 - int.parse(balance)}',
  'balance': balance,
  'payout_status': status == 'awaiting_payout' ? 'pending' : 'succeeded',
  'pay_to': '+256700000000',
  'next_due_date': status == 'active' ? '2026-12-01' : null,
  'next_due_amount': status == 'active' ? '55000' : null,
  'amount_overdue': daysOverdue > 0 ? '55000' : '0',
  'days_overdue': daysOverdue,
  'accepted_at': '2026-11-01T09:00:00+00:00',
  'activated_at': '2026-11-01T10:00:00+00:00',
  'closed_at': status == 'repaid' ? '2026-11-20T10:00:00+00:00' : null,
  'instalments': [
    {'number': 1, 'due_date': '2026-12-01', 'amount': '55000', 'status': 'due'},
    {'number': 2, 'due_date': '2027-01-01', 'amount': '55000', 'status': 'due'},
  ],
  'payments': payments,
};

Map<String, dynamic> payment({
  String id = 'pay-1',
  String kind = 'repayment',
  String status = 'pending',
  String amount = '55000',
  String at = '2026-11-10T09:30:00+00:00',
}) => {
  'id': id,
  'kind': kind,
  'amount': amount,
  'status': status,
  'created_at': at,
  'updated_at': at,
};

/// Wraps [child] in the app theme, with an optional router for screens that navigate.
Widget themed(Widget child, {ThemeMode mode = ThemeMode.light}) => MaterialApp(
  theme: AppTheme.lightTheme,
  darkTheme: AppTheme.darkTheme,
  themeMode: mode,
  home: child,
);

/// A router whose `/` shows [child] and every other path shows its own name.
GoRouter probeRouter(Widget child, {List<String> extra = const []}) => GoRouter(
  routes: [
    GoRoute(path: '/', builder: (_, _) => child),
    GoRoute(
      path: '/:a',
      builder: (_, state) => Scaffold(body: Text('at ${state.uri}')),
      routes: [
        GoRoute(
          path: ':b',
          builder: (_, state) => Scaffold(body: Text('at ${state.uri}')),
          routes: [
            GoRoute(
              path: ':c',
              builder: (_, state) => Scaffold(body: Text('at ${state.uri}')),
              routes: [
                GoRoute(
                  path: ':d',
                  builder: (_, state) =>
                      Scaffold(body: Text('at ${state.uri}')),
                ),
              ],
            ),
          ],
        ),
      ],
    ),
  ],
);

Widget routed(GoRouter router) =>
    MaterialApp.router(theme: AppTheme.lightTheme, routerConfig: router);

/// Settles animations without waiting forever on spinners.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}
