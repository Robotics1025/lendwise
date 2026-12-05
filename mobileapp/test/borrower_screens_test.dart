import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/core/config/support_contacts.dart';
import 'package:lendwise_mobile/core/widgets/detail_page.dart';
import 'package:lendwise_mobile/features/applications/offer_review_screen.dart';
import 'package:lendwise_mobile/features/credit/credit_level_screen.dart';
import 'package:lendwise_mobile/features/dashboard/applications_screen.dart';
import 'package:lendwise_mobile/features/dashboard/help_screen.dart';
import 'package:lendwise_mobile/features/dashboard/legal_screen.dart';
import 'package:lendwise_mobile/features/dashboard/loan_widgets.dart';
import 'package:lendwise_mobile/features/dashboard/menu_screen.dart';
import 'package:lendwise_mobile/features/dashboard/settings_screen.dart';
import 'package:lendwise_mobile/features/loans/loan_screens.dart';
import 'package:lendwise_mobile/features/notifications/notifications_screen.dart';
import 'package:lendwise_mobile/data/mobile_money.dart';
import 'package:lendwise_mobile/features/repayment/repay_flow_screen.dart';
import 'package:lendwise_mobile/features/repayment/repayment_screens.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'support/fake_backend.dart';

void phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}

Future<void> show(WidgetTester tester, Widget screen) async {
  phone(tester);
  await tester.pumpWidget(routed(probeRouter(screen)));
  await settle(tester);
}

Future<void> reveal(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(
    finder,
    150,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pump(const Duration(milliseconds: 100));
}

/// Removes the screen so its timers stop before the test ends.
Future<void> close(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 1));
}

Future<AppState> verified(FakeBackend backend) async {
  final state = backend.state();
  await signIn(backend, state);
  return state;
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  group('notifications inbox', () {
    Map<String, dynamic> note(String id, String at, {bool read = false}) => {
      'id': id,
      'kind': 'repayment_received',
      'title': 'Title $id',
      'body': 'Body $id',
      'data': {'route': '/loans/loan-1'},
      'created_at': at,
      'read_at': read ? at : null,
    };

    testWidgets('groups by day, marks read and follows the route', (
      tester,
    ) async {
      final backend = FakeBackend()
        ..json('GET /v1/me/notifications', {
          'items': [
            note('n1', '2026-11-11T08:00:00Z'),
            note('n2', '2026-11-10T08:00:00Z', read: true),
          ],
          'next_cursor': null,
          'unread_count': 1,
        })
        ..json('POST /v1/me/notifications/n1/read', null);
      final state = backend.state();
      await show(
        tester,
        NotificationsScreen(
          appState: state,
          clock: () => DateTime(2026, 11, 11, 12),
        ),
      );
      expect(find.text('Today'), findsOneWidget);
      expect(find.text('Yesterday'), findsOneWidget);
      expect(find.byKey(const ValueKey('unread-dot')), findsOneWidget);
      await tester.tap(find.text('Title n1'));
      await settle(tester);
      expect(backend.calls, contains('POST /v1/me/notifications/n1/read'));
      expect(state.notifications.unreadCount, 0);
      expect(find.text('at /loans/loan-1'), findsOneWidget);
    });

    testWidgets('mark all read clears the unread dots', (tester) async {
      final backend = FakeBackend()
        ..json('GET /v1/me/notifications', {
          'items': [note('n1', '2026-11-11T08:00:00Z')],
          'next_cursor': null,
          'unread_count': 1,
        })
        ..json('POST /v1/me/notifications/read-all', null);
      await show(tester, NotificationsScreen(appState: backend.state()));
      await tester.tap(find.text('Mark all read'));
      await settle(tester);
      expect(find.byKey(const ValueKey('unread-dot')), findsNothing);
      expect(find.text('Mark all read'), findsNothing);
    });

    testWidgets('shows an empty state before the API ships', (tester) async {
      await show(tester, NotificationsScreen(appState: FakeBackend().state()));
      expect(find.text('No notifications yet'), findsOneWidget);
    });
  });

  group('offer review', () {
    Map<String, dynamic> application(String expires) => {
      'id': 'app-1',
      'status': 'approved',
      'amount': '100000',
      'offer': {
        'expires_at': expires,
        'confirmation_text_required': 'I agree to repay UGX 110,000.',
        'quote': {
          'principal': '100000',
          'amount_received': '95000',
          'total_interest': '10000',
          'total_repayable': '110000',
          'fees': [
            {'name': 'Processing fee', 'amount': '5000'},
          ],
          'instalments': [
            {'number': 1, 'due_date': '2026-12-01', 'amount': '55000'},
            {'number': 2, 'due_date': '2027-01-01', 'amount': '55000'},
          ],
        },
      },
    };

    testWidgets('an application in review shows its details and progress', (
      tester,
    ) async {
      final backend = FakeBackend()
        ..json('GET /v1/loan-applications/app-1', {
          'id': 'app-1',
          'status': 'submitted',
          'amount': '100000',
          'term': 1,
          'term_unit': 'month',
          'submitted_at': '2026-11-11T09:00:00+00:00',
          'sla_due_at': '2026-11-12T09:00:00+00:00',
          'applicant': {'purpose': 'Business'},
          'decision': null,
          'offer': null,
        });
      await show(
        tester,
        OfferReviewScreen(appState: backend.state(), applicationId: 'app-1'),
      );
      expect(find.text('Application'), findsOneWidget);
      expect(find.text('UGX 100,000'), findsOneWidget);
      expect(find.text('Application received'), findsOneWidget);
      expect(find.text('Business'), findsOneWidget);
      expect(find.text('1 month'), findsOneWidget);
      expect(find.text('APP1'), findsOneWidget);
      expect(find.textContaining('Our team is reviewing'), findsOneWidget);
      await close(tester);
    });

    testWidgets('accepting needs the confirmation, then goes to Home', (
      tester,
    ) async {
      final backend = FakeBackend()
        ..json(
          'GET /v1/loan-applications/app-1',
          application('2026-11-12T12:00:00Z'),
        )
        ..json('POST /v1/loan-applications/app-1/offer/acceptance', {})
        ..json('GET /v1/me/borrowing-limit', {'limit': '100000'})
        ..json('GET /v1/me/loan-applications', {
          'items': [],
          'next_cursor': null,
        })
        ..json('GET /v1/me/loans', []);
      await show(
        tester,
        OfferReviewScreen(
          appState: backend.state(),
          applicationId: 'app-1',
          clock: () => DateTime.utc(2026, 11, 11, 10),
        ),
      );
      expect(find.text('UGX 95,000'), findsWidgets);
      expect(find.text('Processing fee'), findsOneWidget);
      expect(find.text('Offer expires in 1 day 2 h'), findsOneWidget);
      final accept = find.widgetWithText(FilledButton, 'Accept offer');
      expect(tester.widget<FilledButton>(accept).onPressed, isNull);
      await reveal(tester, find.byKey(const ValueKey('offer-confirm')));
      await tester.tap(find.byKey(const ValueKey('offer-confirm')));
      await tester.pump();
      await reveal(tester, accept);
      await tester.tap(accept);
      await settle(tester);
      await tester.tap(find.text('Yes, accept'));
      await settle(tester);
      final sent = backend.requests.firstWhere(
        (r) => r.url.path.endsWith('/offer/acceptance'),
      );
      expect(jsonDecode(sent.body), {
        'quote_total_repayable': '110000',
        'confirmation_text': 'I agree to repay UGX 110,000.',
      });
      expect(sent.headers['Idempotency-Key'], isNotNull);
      expect(find.text('at /dashboard/home'), findsOneWidget);
      await close(tester);
    });

    testWidgets('an expired offer cannot be accepted', (tester) async {
      final backend = FakeBackend()
        ..json(
          'GET /v1/loan-applications/app-1',
          application('2026-11-10T12:00:00Z'),
        );
      await show(
        tester,
        OfferReviewScreen(
          appState: backend.state(),
          applicationId: 'app-1',
          clock: () => DateTime.utc(2026, 11, 11),
        ),
      );
      expect(find.text('This offer has expired.'), findsOneWidget);
      final accept = find.widgetWithText(FilledButton, 'Accept offer');
      expect(tester.widget<FilledButton>(accept).onPressed, isNull);
      await close(tester);
    });

    testWidgets('declining asks first', (tester) async {
      final backend = FakeBackend()
        ..json(
          'GET /v1/loan-applications/app-1',
          application('2026-11-12T12:00:00Z'),
        );
      await show(
        tester,
        OfferReviewScreen(
          appState: backend.state(),
          applicationId: 'app-1',
          clock: () => DateTime.utc(2026, 11, 11),
        ),
      );
      await reveal(tester, find.text('Decline'));
      await tester.tap(find.text('Decline'));
      await settle(tester);
      expect(find.text('Decline this offer?'), findsOneWidget);
      await tester.tap(find.text('Decline offer'));
      await settle(tester);
      expect(find.text('at /dashboard/home'), findsOneWidget);
      await close(tester);
    });

    test('time left reads naturally', () {
      expect(timeLeft(const Duration(days: 2, hours: 3)), '2 days 3 h');
      expect(timeLeft(const Duration(hours: 3, minutes: 5)), '3 h 5 min');
      expect(timeLeft(const Duration(minutes: 4, seconds: 9)), '4 min 9 s');
      expect(timeLeft(Duration.zero), 'Expired');
    });
  });

  group('applications', () {
    testWidgets('an offer-ready application opens its review', (tester) async {
      final backend = FakeBackend()
        ..json('GET /v1/me/borrowing-limit', {'limit': '100000'})
        ..json('GET /v1/me/loan-applications', {
          'items': [
            {
              'id': 'app-1',
              'status': 'approved',
              'amount': '100000',
              'term': 30,
              'term_unit': 'day',
              'submitted_at': '2026-11-10T08:00:00Z',
            },
            {
              'id': 'app-0',
              'status': 'rejected',
              'amount': '50000',
              'term': 14,
              'term_unit': 'day',
              'submitted_at': '2026-10-10T08:00:00Z',
            },
          ],
          'next_cursor': null,
        })
        ..json('GET /v1/me/loans', []);
      await show(tester, ApplicationsScreen(appState: backend.state()));
      expect(find.text('Offer ready'), findsOneWidget);
      expect(find.text('Not approved'), findsOneWidget);
      await tester.tap(find.text('Review your offer'));
      await settle(tester);
      expect(find.text('at /applications/app-1'), findsOneWidget);
    });
  });

  group('repayment', () {
    testWidgets('waits for approval, then opens the receipt', (tester) async {
      var status = 'pending';
      final backend = FakeBackend()
        ..on(
          'GET /v1/me/loans/loan-1',
          (_) => loan(payments: [payment(status: status)]),
        );
      await show(
        tester,
        RepayWaitingScreen(
          appState: backend.state(),
          loanId: 'loan-1',
          paymentId: 'pay-1',
        ),
      );
      expect(find.text('Approve the payment on your phone'), findsOneWidget);
      status = 'succeeded';
      await tester.pump(const Duration(seconds: 3));
      await settle(tester);
      expect(find.text('at /loans/loan-1/receipt/pay-1'), findsOneWidget);
      await close(tester);
    });

    testWidgets('repay opens the repay flow', (tester) async {
      final state = FakeBackend().state();
      await show(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => showRepaySheet(context, state, loan()),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await settle(tester);
      expect(find.text('at /loans/loan-1/repay'), findsOneWidget);
    });

    testWidgets('pay part from another number: amount, method, confirm', (
      tester,
    ) async {
      final after = loan(payments: [payment(id: 'pay-7')]);
      final backend = FakeBackend()
        ..json('GET /v1/me/loans', [loan()])
        ..json('GET /v1/me/payment-methods', [
          {
            'id': 'primary',
            'kind': 'mobile_money',
            'msisdn': '+256700000000',
            'network': 'AIRTEL',
            'label': null,
            'primary': true,
            'payouts': true,
            'created_at': null,
          },
        ])
        ..on('POST /v1/me/loans/loan-1/repayments', (_) => after)
        ..json('GET /v1/me/borrowing-limit', {'limit': '100000'})
        ..json('GET /v1/me/loan-applications', {
          'items': [],
          'next_cursor': null,
        });
      final state = backend.state();
      await state.refreshLoans();
      await show(tester, RepayFlowScreen(appState: state, loanId: 'loan-1'));

      expect(find.text('Pay in full'), findsOneWidget);
      await tester.tap(find.text('Pay part'));
      await settle(tester);
      await tester.enterText(
        find.byKey(const ValueKey('part-amount')),
        '20000',
      );
      await tester.tap(find.text('Next'));
      await settle(tester);

      expect(find.text('How do you want to pay?'), findsOneWidget);
      expect(find.text('0700 000 000'), findsOneWidget);
      await tester.tap(find.text('Another number'));
      await settle(tester);
      await tester.enterText(
        find.byKey(const ValueKey('other-number')),
        '0772123456',
      );
      await settle(tester);
      expect(find.text('MTN Mobile Money'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await settle(tester);

      expect(find.text('Confirm payment'), findsOneWidget);
      expect(find.text('0772 123 456'), findsOneWidget);
      await tester.tap(find.text('Pay UGX 20,000'));
      await settle(tester);
      final sent = backend.requests.firstWhere(
        (r) => r.url.path.endsWith('/repayments'),
      );
      expect(jsonDecode(sent.body), {
        'amount': '20000',
        'pay_from': '+256772123456',
      });
      expect(sent.headers['Idempotency-Key'], isNotNull);
      expect(
        find.text('at /loans/loan-1/repay/waiting?payment=pay-7'),
        findsOneWidget,
      );
    });

    test('network detection from the first digits', () {
      expect(networkOf('077'), MobileNetwork.mtn);
      expect(networkOf('+25670'), MobileNetwork.airtel);
      expect(networkOf('0712'), isNull);
      expect(normaliseMsisdn('0772 123 456'), '+256772123456');
      expect(normaliseMsisdn('0772'), isNull);
    });

    testWidgets('a failed payment offers a retry', (tester) async {
      final backend = FakeBackend()
        ..on(
          'GET /v1/me/loans/loan-1',
          (_) => loan(payments: [payment(status: 'failed')]),
        );
      await show(
        tester,
        RepayWaitingScreen(
          appState: backend.state(),
          loanId: 'loan-1',
          paymentId: 'pay-1',
        ),
      );
      expect(find.text('The payment did not go through'), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
      await close(tester);
    });

    testWidgets('stops polling after the time limit', (tester) async {
      final backend = FakeBackend()
        ..on(
          'GET /v1/me/loans/loan-1',
          (_) => loan(payments: [payment(status: 'pending')]),
        );
      await show(
        tester,
        RepayWaitingScreen(
          appState: backend.state(),
          loanId: 'loan-1',
          paymentId: 'pay-1',
          limit: const Duration(seconds: 9),
        ),
      );
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(seconds: 3));
      }
      await settle(tester);
      expect(find.text('Still waiting for your approval'), findsOneWidget);
      final polls = backend.calls
          .where((c) => c == 'GET /v1/me/loans/loan-1')
          .length;
      expect(polls, lessThanOrEqualTo(4));
      await close(tester);
    });

    testWidgets('the receipt shows amount, reference and balance', (
      tester,
    ) async {
      final backend = FakeBackend();
      final state = backend.state()
        ..loans = [
          loan(
            balance: '55000',
            payments: [payment(status: 'succeeded')],
          ),
        ];
      await show(
        tester,
        ReceiptScreen(appState: state, loanId: 'loan-1', paymentId: 'pay-1'),
      );
      expect(find.text('Payment received'), findsOneWidget);
      expect(find.text('UGX 55,000'), findsWidgets);
      expect(find.text('pay-1'), findsOneWidget);
      expect(find.text('Balance left'), findsOneWidget);
      expect(find.text('Share receipt'), findsOneWidget);
    });
  });

  group('loans and transactions', () {
    final loans = [
      loan(
        payments: [
          payment(
            id: 'out-1',
            kind: 'payout',
            status: 'succeeded',
            amount: '95000',
            at: '2026-11-01T10:00:00Z',
          ),
          payment(id: 'in-1', status: 'succeeded', at: '2026-11-09T10:00:00Z'),
        ],
      ),
      loan(id: 'loan-0', status: 'repaid', balance: '0'),
    ];

    testWidgets(
      'current loans, then history with past loans and applications',
      (tester) async {
        final backend = FakeBackend()
          ..json('GET /v1/me/loans', loans)
          ..json('GET /v1/me/borrowing-limit', {'limit': '100000'})
          ..json('GET /v1/me/loan-applications', {
            'items': [
              {
                'id': 'app-9',
                'status': 'rejected',
                'amount': '300000',
                'submitted_at': '2026-10-01T09:00:00+00:00',
              },
            ],
            'next_cursor': null,
          });
        final state = backend.state();
        await signIn(backend, state);
        await show(tester, LoansScreen(appState: state));
        expect(find.text('Borrowed in total'), findsOneWidget);
        expect(find.text('left to repay'), findsWidgets);
        await tester.tap(find.byKey(const ValueKey('loans-tab-1')));
        await settle(tester);
        expect(find.text('Loan repaid'), findsOneWidget);
        expect(find.text('Not approved'), findsWidgets);
        await tester.tap(find.byKey(const ValueKey('history-declined')));
        await settle(tester);
        expect(find.text('Loan repaid'), findsNothing);
        await tester.ensureVisible(find.text('UGX 300,000'));
        await settle(tester);
        await tester.tap(find.text('UGX 300,000'));
        await settle(tester);
        expect(find.text('at /applications/app-9'), findsOneWidget);
      },
    );

    testWidgets('transactions list payouts and repayments newest first', (
      tester,
    ) async {
      final backend = FakeBackend()..json('GET /v1/me/loans', loans);
      await show(tester, TransactionsScreen(appState: backend.state()));
      final repayment = tester.getTopLeft(
        find.byKey(const ValueKey('payment-in-1')),
      );
      final payout = tester.getTopLeft(
        find.byKey(const ValueKey('payment-out-1')),
      );
      expect(repayment.dy, lessThan(payout.dy));
      expect(find.text('Loan received'), findsOneWidget);
      expect(find.text('Repayment'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('payment-in-1')));
      await settle(tester);
      expect(find.text('at /loans/loan-1/receipt/in-1'), findsOneWidget);
    });

    test('transactions sort across loans', () {
      final rows = allPayments(loans);
      expect(rows.map((r) => r.$2['id']), ['in-1', 'out-1']);
    });
  });

  group('overdue and payout help', () {
    late List<Uri> opened;
    setUp(() {
      opened = [];
      openLink = (uri) async {
        opened.add(uri);
        return true;
      };
    });

    testWidgets('overdue explains plainly and offers contact', (tester) async {
      final state = FakeBackend().state()..loans = [loan(daysOverdue: 5)];
      await show(tester, OverdueScreen(appState: state, loanId: 'loan-1'));
      expect(find.text('5 days overdue'), findsOneWidget);
      expect(find.text('UGX 55,000'), findsOneWidget);
      expect(find.textContaining('lower it'), findsOneWidget);
      await reveal(tester, find.textContaining('never contact your family'));
      expect(find.textContaining('never contact your family'), findsOneWidget);
      expect(find.text('Repay now'), findsOneWidget);
      await reveal(tester, find.text('Call us'));
      await tester.tap(find.text('Call us'));
      await tester.pump();
      expect(opened, [SupportContacts.callUri]);
    });

    testWidgets('payout help offers WhatsApp and email', (tester) async {
      final state = FakeBackend().state()
        ..loans = [loan(status: 'payout_failed')];
      await show(tester, PayoutHelpScreen(appState: state, loanId: 'loan-1'));
      expect(find.text('We could not send your money'), findsOneWidget);
      await reveal(tester, find.text('WhatsApp'));
      await tester.tap(find.text('WhatsApp'));
      await tester.pump();
      expect(opened.single.host, 'wa.me');
    });

    testWidgets('help lists FAQs and contacts', (tester) async {
      await show(tester, const HelpScreen());
      await tester.tap(find.text('How do I repay?'));
      await settle(tester);
      expect(find.textContaining('approve it with your PIN'), findsOneWidget);
      await reveal(tester, find.text('Email'));
      await tester.tap(find.text('Email'));
      await tester.pump();
      expect(opened.single.scheme, 'mailto');
      expect(opened.single.path, SupportContacts.email);
    });
  });

  group('credit level', () {
    testWidgets('shows limit, ladder and how to grow', (tester) async {
      final backend = FakeBackend()
        ..json('GET /v1/me/borrowing-limit', {
          'limit': '100000',
          'level': 2,
          'status': 'active',
          'levels': [
            {'level': 1, 'limit': '50000'},
            {'level': 2, 'limit': '100000'},
            {'level': 3, 'limit': '200000'},
          ],
          'next_limit': '200000',
          'how_to_increase': 'Repay on time to unlock UGX 200,000',
        });
      await show(tester, CreditLevelScreen(appState: backend.state()));
      expect(find.text('Level 2 of 3'), findsOneWidget);
      expect(find.text('UGX 100,000'), findsWidgets);
      expect(find.text('Next: UGX 200,000'), findsOneWidget);
      await reveal(tester, find.text('Level 3'));
      expect(find.text('You are here'), findsOneWidget);
      expect(find.text('Level 3'), findsOneWidget);
      expect(
        find.text('Repay on time to unlock UGX 200,000', skipOffstage: false),
        findsWidgets,
      );
    });
  });

  group('legal', () {
    test('Markdown blocks parse', () {
      final blocks = parseMarkdown('# Title\n\nOne\ntwo\n\n- a\n1. b\n---');
      expect(blocks.map((b) => b.kind), ['h1', 'p', 'li', 'ol1', 'hr']);
      expect(blocks[1].text, 'One two');
    });

    testWidgets('each document renders from its asset', (tester) async {
      for (final document in LegalDocument.values) {
        await show(tester, LegalScreen(document: document));
        expect(find.byType(MarkdownView), findsOneWidget);
        expect(find.textContaining('DRAFT'), findsWidgets);
      }
    });

    testWidgets('the index lists every document', (tester) async {
      await show(tester, const LegalIndexScreen());
      for (final document in LegalDocument.values) {
        expect(find.text(document.title), findsOneWidget);
      }
      await tester.tap(find.text('Loan agreement'));
      await settle(tester);
      expect(find.text('at /legal/loan-agreement'), findsOneWidget);
    });
  });

  group('settings', () {
    testWidgets('notification toggles save preferences', (tester) async {
      final backend = FakeBackend()
        ..json('GET /v1/me/notification-preferences', {
          'push': true,
          'sms': true,
          'email': false,
          'marketing': false,
        })
        ..on('PUT /v1/me/notification-preferences', (r) => jsonDecode(r.body));
      await show(tester, SettingsScreen(appState: backend.state()));
      await tester.tap(find.byKey(const ValueKey('pref-sms')));
      await settle(tester);
      final put = backend.requests.firstWhere((r) => r.method == 'PUT');
      expect(jsonDecode(put.body), {
        'push': true,
        'sms': false,
        'email': false,
        'marketing': false,
      });
    });

    testWidgets('without the API, explains instead of failing', (tester) async {
      await show(tester, SettingsScreen(appState: FakeBackend().state()));
      expect(
        find.textContaining('Notification choices will appear here soon'),
        findsOneWidget,
      );
    });

    testWidgets('deleting the account asks first, then sends a request', (
      tester,
    ) async {
      final backend = FakeBackend()
        ..on(
          'POST /v1/me/data-requests',
          (r) => http.Response(
            jsonEncode({
              'id': 'dr-1',
              'kind': jsonDecode(r.body)['kind'],
              'status': 'received',
              'created_at': '2026-11-11T08:00:00Z',
              'due_at': '2026-12-11T08:00:00Z',
            }),
            201,
          ),
        );
      await show(tester, SettingsScreen(appState: backend.state()));
      await reveal(tester, find.text('Delete my account'));
      await tester.tap(find.text('Delete my account'));
      await settle(tester);
      expect(find.text('Delete your account?'), findsOneWidget);
      await tester.tap(find.text('Yes, delete my account'));
      await settle(tester);
      final sent = backend.requests.firstWhere(
        (r) => r.url.path == '/v1/me/data-requests' && r.method == 'POST',
      );
      expect(jsonDecode(sent.body), {'kind': 'deletion'});
      final notice = find.text(
        'Request received. We will respond by 11 Dec 2026.',
      );
      await reveal(tester, notice);
      expect(notice, findsOneWidget);
    });
  });

  group('menu', () {
    testWidgets('a verified borrower sees only working destinations', (
      tester,
    ) async {
      final backend = FakeBackend();
      final state = await verified(backend);
      await show(tester, Scaffold(body: MenuScreen(appState: state)));
      // Only destinations that open a working page; duplicates of Home and Help are gone.
      for (final label in [
        'My loans',
        'Transactions',
        'Applications',
        'My level',
        'Invite friends',
        'Legal',
      ]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      for (final gone in ['Credit', 'Notifications', 'Help', 'My documents']) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
      for (final (label, route) in [
        ('My loans', '/loans'),
        ('Transactions', '/transactions'),
        ('My level', '/credit/level'),
        ('Invite friends', '/invite'),
        ('Legal', '/legal'),
      ]) {
        await show(tester, Scaffold(body: MenuScreen(appState: state)));
        await tester.tap(find.text(label));
        await settle(tester);
        expect(find.text('at $route'), findsOneWidget, reason: label);
      }
    });
  });

  testWidgets('screens render in dark mode', (tester) async {
    phone(tester);
    final state = FakeBackend().state()..loans = [loan(daysOverdue: 2)];
    await tester.pumpWidget(
      themed(OverdueScreenHost(state: state), mode: ThemeMode.dark),
    );
    await settle(tester);
    expect(find.text('2 days overdue'), findsOneWidget);
  });
}

/// Hosts a screen that uses go_router in a dark-themed app.
class OverdueScreenHost extends StatelessWidget {
  final AppState state;
  const OverdueScreenHost({super.key, required this.state});

  @override
  Widget build(BuildContext context) => Theme(
    data: Theme.of(context),
    child: Builder(
      builder: (context) => OverdueScreen(appState: state, loanId: 'loan-1'),
    ),
  );
}
