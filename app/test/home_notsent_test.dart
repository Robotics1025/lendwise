import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/home_live.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/screens/help/help_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/home/home_screen.dart';
import 'package:lendwise_mobile/screens/loans/loans_screens.dart';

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

  test('liveHome uses actual network name and enables Request again for notSent', () {
    final session = Session()
      ..live = true
      ..phone = '+256701648706'
      ..level = 1
      ..limit = 100000
      ..levelLimits = const [100000, 220000, 400000]
      ..home = HomeStates.notSent
      ..loans = [
        Loan(
          reference: '5baab4a4-1fc2-44ad-855b-1476dbde345e',
          amount: 50000,
          interest: 583,
          repaid: 0,
          dueDate: DateTime(2027, 1, 13),
          startDate: DateTime(2026, 12, 30),
          payoutLabel: 'Airtel 0701 648 706',
          purpose: 'Business',
          stage: LoanStage.notSent,
        ),
      ];

    final view = liveHome(session);

    expect(view.heroTitle, 'UGX 50,000');
    expect(view.heroBody, 'Airtel could not complete the transfer. Nothing is owed yet.');
    expect(view.heroBody, isNot(contains('MTN')));
    expect(view.cta, 'Next steps');
    expect(view.actions[0].sub, 'Request again');
    expect(view.actions[0].live, isTrue);
    expect(view.actions[1].sub, 'Nothing due');
    expect(view.actions[1].live, isFalse);
    expect(view.levelNote, 'Your level stays the same while we sort out the payout.');
  });

  test('heroCutoutWidthFor keeps 171 for short labels and expands for long labels', () {
    expect(heroCutoutWidthFor('Verify ID'), 171);
    expect(heroCutoutWidthFor('Next steps'), 171);
    expect(heroCutoutWidthFor('What happens next'), greaterThan(171));
  });

  testWidgets('HomeScreen renders notSent with long and short CTAs without overflow', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    await t.pumpWidget(
      _wrap(
        const HomeScreen(
          view: HomeView(
            heroLabel: 'My loan was not sent',
            chip: 'Not sent',
            chipLate: true,
            heroTitle: 'UGX 50,000',
            titleIsAmount: true,
            heroBody: 'Airtel could not complete the transfer. Nothing is owed yet.',
            cta: 'What happens next',
            actions: [
              QuickAction('Request again', live: true),
              QuickAction('Nothing due'),
              QuickAction('Level 1', live: true),
              QuickAction('Share code', live: true),
            ],
            level: 1,
            levelLimit: 'UGX 100,000',
            levelNote: 'Your level stays the same while we sort out the payout.',
          ),
          name: 'Specimen Demo',
        ),
      ),
    );
    await t.pumpAndSettle();
    expect(find.text('What happens next'), findsOneWidget);
    expect(t.takeException(), isNull);

    await t.pumpWidget(
      _wrap(
        const HomeScreen(
          view: HomeStates.notSent,
          name: 'Specimen Demo',
        ),
      ),
    );
    await t.pumpAndSettle();
    expect(find.text('Next steps'), findsOneWidget);
    expect(find.text('Request again'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('SupportAssistantScreen payout_failed topic wires Contact admin and Request again', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    var contacted = 0;
    var requestedAgain = 0;
    await t.pumpWidget(
      _wrap(
        SupportAssistantScreen(
          startTopic: 'payout_failed',
          facts: const SupportFacts(
            limit: 100000,
            level: 1,
            failedPayoutAmount: 50000,
            failedPayoutLabel: 'Airtel 0701 648 706',
            failedPayoutRef: 'LN-5BAAB4A4',
          ),
          onBack: () {},
          onTopics: () {},
          onSeeLevel: () {},
          onRepay: () {},
          onAsk: (_) {},
          onPerson: () => contacted++,
          onBorrowAgain: () => requestedAgain++,
        ),
      ),
    );
    await t.pumpAndSettle();

    expect(find.text('Your payout was not sent'), findsOneWidget);
    expect(find.text('UGX 50,000'), findsOneWidget);
    expect(find.text('Contact admin'), findsOneWidget);
    expect(find.text('Request again'), findsOneWidget);

    await t.tap(find.text('Contact admin'));
    await t.pump();
    await t.tap(find.text('Request again'));
    await t.pump();

    expect(contacted, 1);
    expect(requestedAgain, 1);
  });
}
