import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/core/validation/form_rules.dart';
import 'package:lendwise_mobile/features/dashboard/settings_screen.dart';
import 'package:lendwise_mobile/features/loan_application/loan_amount_screen.dart';
import 'package:lendwise_mobile/features/repayment/repay_flow_screen.dart';
import 'package:lendwise_mobile/features/support/support_screens.dart';

import 'support/fake_backend.dart';

void _phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}

Future<void> _show(WidgetTester tester, Widget screen) async {
  _phone(tester);
  await tester.pumpWidget(routed(probeRouter(screen)));
  await settle(tester);
}

Finder _button(String label) => find.widgetWithText(FilledButton, label);

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  group('loan amount', () {
    FakeBackend backend() => FakeBackend()
      ..json('GET /v1/me', me())
      ..json('GET /v1/me/borrowing-limit', {'limit': '1000000'})
      ..json('GET /v1/me/loan-applications', {'items': [], 'next_cursor': null})
      ..json('GET /v1/me/loans', [])
      ..json('GET /v1/loan-products/published', [
        {
          'product_id': 'quick',
          'version': 1,
          'currency': 'UGX',
          'min_amount': '50000',
          'max_amount': '2000000',
          'term_unit': 'day',
          'allowed_terms': [30],
        },
      ]);

    test('the suggested amount is the middle, rounded to 1,000', () {
      expect(suggestedAmount(50000, 1000000), 525000);
      expect(suggestedAmount(50000, 50500), 50000);
    });

    testWidgets('starts at a middle amount, grouped, and explains a bad one', (
      tester,
    ) async {
      await _show(tester, LoanAmountScreen(appState: backend().state()));
      expect(find.text('525,000'), findsOneWidget);
      expect(find.text('1,000,000'), findsNothing);
      final field = find.byType(TextField);
      await tester.enterText(field, '2000');
      await tester.pump();
      expect(
        find.text('Enter between UGX 50,000 and UGX 1,000,000.'),
        findsOneWidget,
      );
      expect(tester.widget<FilledButton>(_button('Next')).onPressed, isNull);
      await tester.enterText(field, '12345678');
      await tester.pump();
      // At most as many digits as the largest amount (7), so the eighth is refused.
      expect(find.text('12,345,678'), findsNothing);
      await tester.enterText(field, '');
      await tester.pump();
      expect(
        find.text('Enter between UGX 50,000 and UGX 1,000,000.'),
        findsOneWidget,
      );
    });
  });

  group('repay', () {
    FakeBackend backend({String balance = '110000'}) => FakeBackend()
      ..json('GET /v1/me/loans', [
        {...loan(), 'balance': balance},
      ])
      ..json('GET /v1/me/payment-methods', [
        {
          'id': 'primary',
          'kind': 'mobile_money',
          'msisdn': '+256700000000',
          'network': 'AIRTEL',
          'primary': true,
        },
      ])
      ..on(
        'POST /v1/me/loans/loan-1/repayments',
        (_) => loan(payments: [payment(id: 'pay-1')]),
      );

    testWidgets('a part payment is at least UGX 500, at most 12 digits', (
      tester,
    ) async {
      final api = backend();
      final state = api.state();
      await state.refreshLoans();
      await _show(tester, RepayFlowScreen(appState: state, loanId: 'loan-1'));
      await tester.tap(find.text('Pay part'));
      await settle(tester);
      final part = find.byKey(const ValueKey('part-amount'));
      await tester.enterText(part, '400');
      await tester.pump();
      expect(
        find.textContaining('The smallest payment is UGX 500'),
        findsOneWidget,
      );
      await tester.tap(find.text('Next'));
      await settle(tester);
      expect(find.text('How do you want to pay?'), findsNothing);
      await tester.enterText(part, '1234567890123456');
      await tester.pump();
      final typed = tester.widget<TextField>(part).controller!.text;
      expect(typed.replaceAll(',', '').length, lessThanOrEqualTo(12));
    });

    testWidgets('pay in full sends the balance exactly as the server gave it', (
      tester,
    ) async {
      final api = backend(balance: '110000.50');
      final state = api.state();
      await state.refreshLoans();
      await _show(tester, RepayFlowScreen(appState: state, loanId: 'loan-1'));
      await tester.tap(find.text('Next'));
      await settle(tester);
      await tester.tap(find.text('Next'));
      await settle(tester);
      await tester.tap(find.textContaining('Pay UGX'));
      await settle(tester);
      final sent = api.requests.firstWhere(
        (r) => r.url.path.endsWith('/repayments'),
      );
      expect(jsonDecode(sent.body)['amount'], '110000.50');
    });
  });

  group('settings', () {
    FakeBackend backend({bool verified = false}) => FakeBackend()
      ..json('GET /v1/me', {
        ...me(),
        'email': verified ? 'jane@example.com' : null,
        'email_verified': verified,
      })
      ..json('GET /v1/me/notification-preferences', {
        'push': true,
        'sms': true,
        'email': true,
        'marketing': false,
      });

    testWidgets('email receipts are hidden without a verified email', (
      tester,
    ) async {
      await _show(tester, SettingsScreen(appState: backend().state()));
      expect(find.byKey(const ValueKey('pref-sms')), findsOneWidget);
      expect(find.byKey(const ValueKey('pref-email')), findsNothing);
    });

    testWidgets('and shown with one', (tester) async {
      await _show(
        tester,
        SettingsScreen(appState: backend(verified: true).state()),
      );
      expect(find.byKey(const ValueKey('pref-email')), findsOneWidget);
    });
  });

  testWidgets('a support message stops at 2000 code points, with a counter', (
    tester,
  ) async {
    final api = FakeBackend()
      ..on(
        'GET /v1/me/support/tickets/t-1',
        (_) => {
          'id': 't-1',
          'reference': 'LW-ABC123',
          'category': 'repayment',
          'subject': 'Help',
          'status': 'open',
          'created_at': '2026-11-12T09:00:00Z',
          'updated_at': '2026-11-12T09:05:00Z',
          'unread': 0,
          'messages': [],
        },
      )
      ..on('POST /v1/me/support/tickets/t-1/messages', (_) {
        return http.Response('{}', 201);
      });
    await _show(
      tester,
      TicketChatScreen(appState: api.state(), ticketId: 't-1'),
    );
    final input = find.byKey(const ValueKey('chat-input'));
    await tester.enterText(input, '😀' * 2100);
    await tester.pump();
    final text = tester.widget<TextField>(input).controller!.text;
    expect(text.runes.length, messageMaxLength);
    expect(find.text('2000 / 2000'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });
}
