import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart';
import 'package:lendwise_mobile/screens/ai/ask_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/notifications/notifications_screen.dart';

Widget _app(Widget child) =>
    MaterialApp(theme: lwTheme(Brightness.light), home: child);

class _FastBorrow extends DevBorrowGateway {
  @override
  Future<LoanDecision> decision(String reference) async =>
      const LoanDecision.approved();
  @override
  Future<bool> payoutDelivered(String reference) async => true;
}

class _FastVerify extends DevVerifyGateway {
  @override
  Future<bool> identityDecision() async => true;
}

void main() {
  setUpAll(() async {
    final font = FontLoader('DM Sans')
      ..addFont(Future.value(
          ByteData.sublistView(File('assets/fonts/DMSans.ttf').readAsBytesSync())));
    await font.load();
  });

  testWidgets('notifications filter, mark read and empty state', (t) async {
    final now = DateTime(2026, 11, 21, 12);
    final notices = [
      Notice(kind: NoticeKind.moneySent, title: 'Money sent', body: 'b', at: now, unread: true),
      Notice(
          kind: NoticeKind.reminder,
          title: 'Repayment reminder',
          body: 'b',
          at: now.subtract(const Duration(days: 1)),
          unread: true),
    ];
    await t.pumpWidget(_app(NotificationsScreen(
      notices: notices,
      now: now,
      onBack: () {},
      onSettings: () {},
      onOpen: (_) {},
    )));
    expect(find.text('2 unread'), findsOneWidget);
    expect(find.text('TODAY'), findsOneWidget);
    expect(find.text('YESTERDAY'), findsOneWidget);

    await t.tap(find.text('Reminders'));
    await t.pumpAndSettle();
    expect(find.text('Money sent'), findsNothing);
    expect(find.text('Repayment reminder'), findsOneWidget);

    await t.tap(find.text('Account'));
    await t.pumpAndSettle();
    expect(find.text('Nothing here yet'), findsOneWidget);

    await t.tap(find.text('Mark all as read'));
    await t.pumpAndSettle();
    expect(find.text('0 unread'), findsOneWidget);
  });

  testWidgets('AI chat history clears after confirming', (t) async {
    final chats = [AiChat(title: 'Explain my repayment schedule', shared: false)];
    await t.pumpWidget(_app(AiHistoryScreen(chats: chats, onBack: () {}, onOpen: (_) {})));
    expect(find.text('Explain my repayment schedule'), findsOneWidget);
    await t.tap(find.text('Clear chat history'));
    await t.pumpAndSettle();
    expect(find.text('Clear AI chat history?'), findsOneWidget);
    await t.tap(find.text('Clear history'));
    await t.pumpAndSettle();
    expect(find.text('No saved chats'), findsOneWidget);
    expect(chats, isEmpty);
  });

  test('decisions move Home on and add notifications', () async {
    final session = Session();
    watchDecisions(session, VerifyFlow(_FastVerify()), BorrowFlow(_FastBorrow()));

    session.update(home: HomeStates.idChecking);
    await Future<void>.delayed(Duration.zero);
    expect(session.home, same(HomeStates.ready));
    expect(session.idConfirmed, isTrue);
    expect(session.notices.first.title, 'Your identity is confirmed');

    session.update(home: HomeStates.requestChecking);
    await Future<void>.delayed(Duration.zero);
    expect(session.home, same(HomeStates.offerReady));
    expect(session.notices.first.title, 'Your loan offer is ready');

    session.update(home: HomeStates.moneyOnWay);
    await Future<void>.delayed(Duration.zero);
    expect(session.home, same(HomeStates.loanActive));
  });
}
