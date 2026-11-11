import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/data/models/user_model.dart';
import 'package:lendwise_mobile/features/dashboard/borrower_status.dart';
import 'package:lendwise_mobile/features/dashboard/home_screen.dart';

import 'support/fake_backend.dart';

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  BorrowerStage stage({
    KycStatus kyc = KycStatus.verified,
    List<Map<String, dynamic>> loans = const [],
    List<Map<String, dynamic>> applications = const [],
  }) => borrowerStatus(
    kyc: kyc,
    loans: loans,
    applications: applications,
    now: DateTime.utc(2026, 11, 11),
  ).stage;

  group('the Home card follows every stage', () {
    test('identity stages come first', () {
      expect(stage(kyc: KycStatus.notStarted), BorrowerStage.setUp);
      expect(stage(kyc: KycStatus.pending), BorrowerStage.idInReview);
      expect(stage(kyc: KycStatus.actionRequired), BorrowerStage.fixDetails);
    });

    test('verified with nothing open is ready to borrow', () {
      expect(stage(), BorrowerStage.readyToBorrow);
    });

    test('applications: in review, then offer ready', () {
      expect(
        stage(
          applications: [
            {'id': 'a', 'status': 'in_review'},
          ],
        ),
        BorrowerStage.applicationInReview,
      );
      expect(
        stage(
          applications: [
            {
              'id': 'a',
              'status': 'approved',
              'offer': {'expires_at': '2026-11-12T00:00:00Z'},
            },
          ],
        ),
        BorrowerStage.offerReady,
      );
      expect(
        stage(
          applications: [
            {
              'id': 'a',
              'status': 'approved',
              'offer': {'expires_at': '2026-11-10T00:00:00Z'},
            },
          ],
        ),
        BorrowerStage.readyToBorrow,
      );
    });

    test('loans: payout, failure, active, overdue, repaid', () {
      expect(
        stage(loans: [loan(status: 'awaiting_payout')]),
        BorrowerStage.moneyOnTheWay,
      );
      expect(
        stage(loans: [loan(status: 'payout_failed')]),
        BorrowerStage.payoutFailed,
      );
      expect(stage(loans: [loan()]), BorrowerStage.active);
      expect(stage(loans: [loan(daysOverdue: 4)]), BorrowerStage.overdue);
      expect(
        stage(
          loans: [loan(status: 'repaid', balance: '0')],
        ),
        BorrowerStage.repaid,
      );
    });

    test('an open loan outranks an application', () {
      expect(
        stage(
          loans: [loan()],
          applications: [
            {'id': 'a', 'status': 'in_review'},
          ],
        ),
        BorrowerStage.active,
      );
    });
  });

  Future<void> pumpHome(WidgetTester tester, FakeBackend backend) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final state = backend.state();
    await signIn(backend, state);
    final router = probeRouter(Scaffold(body: HomeScreen(appState: state)));
    await tester.pumpWidget(routed(router));
    await settle(tester);
  }

  FakeBackend verifiedBackend({
    List<Map<String, dynamic>> loans = const [],
    int unread = 0,
  }) => FakeBackend()
    ..json('GET /v1/me/borrowing-limit', {'limit': '0', 'levels': []})
    ..json('GET /v1/me/loan-applications', {'items': [], 'next_cursor': null})
    ..json('GET /v1/me/loans', loans)
    ..json('GET /v1/me/notifications', {
      'items': [],
      'next_cursor': null,
      'unread_count': unread,
    });

  testWidgets('Home shows the overdue card and opens the explainer', (
    tester,
  ) async {
    await pumpHome(tester, verifiedBackend(loans: [loan(daysOverdue: 3)]));
    expect(find.byKey(const ValueKey('status-overdue')), findsOneWidget);
    expect(find.text('3 days overdue'), findsOneWidget);
    await tester.tap(find.text('What this means'));
    await settle(tester);
    expect(find.text('at /loans/loan-1/overdue'), findsOneWidget);
  });

  testWidgets('Home bell shows unread count and opens the inbox', (
    tester,
  ) async {
    await pumpHome(tester, verifiedBackend(unread: 3));
    expect(find.byKey(const ValueKey('status-readyToBorrow')), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('notifications-bell')));
    await settle(tester);
    expect(find.text('at /notifications'), findsOneWidget);
  });

  testWidgets('Home links to the credit level', (tester) async {
    await pumpHome(tester, verifiedBackend());
    await tester.tap(find.text('Get higher amounts').last);
    await settle(tester);
    expect(find.text('at /credit/level'), findsOneWidget);
  });

  testWidgets(
    'verified Home shows recent activity instead of the welcome cards',
    (tester) async {
      await pumpHome(
        tester,
        verifiedBackend(
          loans: [
            loan(
              payments: [
                payment(
                  kind: 'payout',
                  status: 'succeeded',
                  at: '2026-11-01T10:00:00+00:00',
                ),
                payment(
                  id: 'pay-2',
                  status: 'succeeded',
                  at: '2026-11-10T09:30:00+00:00',
                ),
              ],
            ),
          ],
        ),
      );
      expect(find.text('WHY CHOOSE LENDWISE?'), findsNothing);
      await tester.scrollUntilVisible(
        find.text('Recent activity'),
        150,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Money sent to you'), findsOneWidget);
      await tester.tap(find.text('Repayment'));
      await settle(tester);
      expect(find.text('at /loans/loan-1/receipt/pay-2'), findsOneWidget);
    },
  );

  testWidgets('Home before verification keeps the welcome cards', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final backend = verifiedBackend();
    final state = backend.state();
    await signIn(backend, state, identity: 'not_started');
    await tester.pumpWidget(
      routed(probeRouter(Scaffold(body: HomeScreen(appState: state)))),
    );
    await settle(tester);
    expect(find.text('Recent activity'), findsNothing);
    expect(find.text('WHY CHOOSE LENDWISE?'), findsOneWidget);
  });
}
