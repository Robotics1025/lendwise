import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/api/sync.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart';
import 'package:lendwise_mobile/screens/help/help_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/loans/loans_screens.dart';

Widget _wrap(Widget child) => MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: lwTheme(Brightness.light),
      home: child,
    );

void main() {
  group('Superseded failed payouts and Home state priority', () {
    final oldFailed = <String, dynamic>{
      'id': '5baab4a4-1fc2-44ad-855b-1476dbde345e',
      'status': 'payout_failed',
      'principal': '50000',
      'accepted_at': '2026-12-30T18:00:00Z',
    };
    final newerRepaid = <String, dynamic>{
      'id': '63dd5335-dcce-4fdc-832b-1b9e860488dc',
      'status': 'repaid',
      'principal': '50000',
      'accepted_at': '2026-12-31T18:32:00Z',
    };
    final newerActive = <String, dynamic>{
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'status': 'active',
      'principal': '100000',
      'days_overdue': 0,
      'accepted_at': '2026-12-31T19:00:00Z',
    };
    final openApp = <String, dynamic>{
      'id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'status': 'submitted',
      'submitted_at': '2026-12-31T19:48:00Z',
    };
    final approvedApp = <String, dynamic>{
      'id': 'b974337c-caad-434f-a000-0f16f9a8cb42',
      'status': 'approved',
      'submitted_at': '2026-12-31T19:48:00Z',
    };

    test('standalone payout_failed stays active as notSent', () {
      final loans = [oldFailed];
      final apps = <Map<String, dynamic>>[];
      expect(isSupersededFailedLoan(oldFailed, loans, apps), isFalse);
      expect(
        resolveHomeState(identity: 'verified', loans: loans, apps: apps),
        same(HomeStates.notSent),
      );
    });

    test('newer submitted request archives older failed payout', () {
      final loans = [oldFailed];
      final apps = [openApp];
      expect(isSupersededFailedLoan(oldFailed, loans, apps), isTrue);
      expect(
        resolveHomeState(identity: 'verified', loans: loans, apps: apps),
        same(HomeStates.requestChecking),
      );
    });

    test('approved Level 2 offer overrides repaid and older failed loans', () {
      final loans = [newerRepaid, oldFailed];
      final apps = [approvedApp];
      expect(isSupersededFailedLoan(oldFailed, loans, apps), isTrue);
      expect(
        resolveHomeState(identity: 'verified', loans: loans, apps: apps),
        same(HomeStates.offerReady),
      );
    });

    test('newer repaid loan with no open apps archives older failed loan', () {
      final loans = [newerRepaid, oldFailed];
      final apps = <Map<String, dynamic>>[];
      expect(isSupersededFailedLoan(oldFailed, loans, apps), isTrue);
      expect(
        resolveHomeState(identity: 'verified', loans: loans, apps: apps),
        same(HomeStates.ready),
      );
    });

    test('newer active loan takes priority over older failed loan', () {
      final loans = [newerActive, oldFailed];
      final apps = <Map<String, dynamic>>[];
      expect(isSupersededFailedLoan(oldFailed, loans, apps), isTrue);
      expect(
        resolveHomeState(identity: 'verified', loans: loans, apps: apps),
        same(HomeStates.loanActive),
      );
    });

    test('Session.activeLoan ignores archived failed loans and prefers active loans', () {
      final archivedFailed = Loan(
        reference: '5baab4a4-1fc2-44ad-855b-1476dbde345e',
        amount: 50000,
        interest: 583,
        repaid: 0,
        dueDate: DateTime(2027, 1, 13),
        startDate: DateTime(2026, 12, 30),
        payoutLabel: 'Airtel 0701 648 706',
        purpose: 'Business',
        stage: LoanStage.notSent,
        archived: true,
      );
      final repaid = Loan(
        reference: '63dd5335-dcce-4fdc-832b-1b9e860488dc',
        amount: 50000,
        interest: 875,
        repaid: 50875,
        dueDate: DateTime(2027, 1, 21),
        startDate: DateTime(2026, 12, 31),
        payoutLabel: 'Airtel 0701 648 706',
        purpose: 'Business',
        stage: LoanStage.closed,
      );
      final session = Session()..loans = [repaid, archivedFailed];
      expect(session.activeLoan, isNull);

      final openFailed = Loan(
        reference: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        amount: 50000,
        interest: 583,
        repaid: 0,
        dueDate: DateTime(2027, 1, 21),
        startDate: DateTime(2026, 12, 31),
        payoutLabel: 'Airtel 0701 648 706',
        purpose: 'Business',
        stage: LoanStage.notSent,
      );
      final active = Loan(
        reference: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        amount: 200000,
        interest: 2333,
        repaid: 0,
        dueDate: DateTime(2027, 1, 21),
        startDate: DateTime(2026, 12, 31),
        payoutLabel: 'Airtel 0701 648 706',
        purpose: 'Business',
        stage: LoanStage.active,
      );
      session.loans = [openFailed, active];
      expect(session.activeLoan?.reference, active.reference);
    });
  });

  testWidgets('MyLoansScreen places archived failed payout under Completed', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    final archivedFailed = Loan(
      reference: '5baab4a4-1fc2-44ad-855b-1476dbde345e',
      amount: 50000,
      interest: 583,
      repaid: 0,
      dueDate: DateTime(2027, 1, 13),
      startDate: DateTime(2026, 12, 30),
      payoutLabel: 'Airtel 0701 648 706',
      purpose: 'Business',
      stage: LoanStage.notSent,
      archived: true,
    );

    await t.pumpWidget(
      _wrap(MyLoansScreen(loans: [archivedFailed], onPay: (_) {}, onDetails: (_) {})),
    );
    await t.pumpAndSettle();

    expect(find.text('On the way to you'), findsNothing);
    expect(find.text('No loans in progress'), findsOneWidget);

    await t.tap(find.text('Completed'));
    await t.pumpAndSettle();

    expect(find.text('Not sent · Archived'), findsOneWidget);
    expect(find.textContaining('Nothing owed'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('SupportAssistantScreen removes fixed topic chips and moves human handoff to header', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    String? asked;
    var personTaps = 0;
    await t.pumpWidget(
      _wrap(
        SupportAssistantScreen(
          facts: const SupportFacts(limit: 200000, level: 2),
          userName: 'Specimen Demo',
          onBack: () {},
          onTopics: () {},
          onSeeLevel: () {},
          onRepay: () {},
          onAsk: (_) {},
          ask: (q) async {
            asked = q;
            return const AssistantAnswer('Your limit is UGX 200,000.');
          },
          onPerson: () => personTaps++,
        ),
      ),
    );
    await t.pumpAndSettle();

    for (final chip in const ['Borrowing', 'Repaying', 'My limit', 'My level']) {
      expect(find.text(chip), findsNothing);
    }
    expect(find.text('Talk to a real person'), findsNothing);
    expect(find.text('Live team'), findsOneWidget);

    await t.tap(find.text('Live team'));
    expect(personTaps, 1);

    await t.enterText(find.byType(TextField), 'What is my limit?');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await t.pumpAndSettle();

    expect(asked, 'What is my limit?');
    expect(find.text('Your limit is UGX 200,000.'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('Splash navigates to PIN right after animation without waiting on network', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    final session = Session();
    final router = createRouter(
      AuthFlow(DevAuthGateway()),
      session,
      VerifyFlow(DevVerifyGateway()),
      BorrowFlow(DevBorrowGateway()),
      restored: Future.value(true),
    );

    await t.pumpWidget(
      MaterialApp.router(
        debugShowCheckedModeBanner: false,
        theme: lwTheme(Brightness.light),
        routerConfig: router,
      ),
    );
    await t.pump(const Duration(milliseconds: 2300));
    await t.pumpAndSettle();

    expect(router.routeInformationProvider.value.uri.path, '/login/pin');
    expect(t.takeException(), isNull);
  });
}
