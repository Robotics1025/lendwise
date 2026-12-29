import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart';
import 'package:lendwise_mobile/screens/borrow/borrow_status_screens.dart';
import 'package:lendwise_mobile/screens/loans/loans_screens.dart';

GoRouter _buildRouter(Session session) => createRouter(
      AuthFlow(DevAuthGateway()),
      session,
      VerifyFlow(DevVerifyGateway()),
      BorrowFlow(DevBorrowGateway()),
    );

Session _seededSession() {
  final now = DateTime(2026, 11, 20);
  return Session()
    ..phone = '+256701648706'
    ..fullName = 'Ruth Atim'
    ..idConfirmed = true
    ..identityStatus = 'verified'
    ..loans = [
      Loan(
        reference: 'LN-2026-0001',
        amount: 200000,
        interest: 10000,
        repaid: 0,
        dueDate: now.add(const Duration(days: 14)),
        startDate: now,
        payoutLabel: 'MTN 0701 648 706',
        purpose: 'Business',
      ),
    ];
}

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

  final redirectCases = <String, String>{
    '/loans/ln-123': '/loans',
    '/applications/app-123': '/applications',
    '/dashboard/credit': '/home',
    '/dashboard/home': '/home',
    '/kyc/documents': '/verify',
    '/credit/level': '/account/level',
    '/invite': '/account/invite',
    '/support/tickets/tkt-42': '/help/chat',
    '/support/history': '/help/chat',
    '/profile/settings': '/settings',
    '/profile/payment-methods': '/account/payments',
    '/loan/choose-amount': '/borrow',
  };

  for (final entry in redirectCases.entries) {
    testWidgets('redirects ${entry.key} to ${entry.value}', (tester) async {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      final router = _buildRouter(_seededSession());
      await tester.pumpWidget(
        MaterialApp.router(theme: lwTheme(Brightness.light), routerConfig: router),
      );
      router.go(entry.key);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));

      expect(router.routeInformationProvider.value.uri.path, entry.value);
    });
  }

  testWidgets('static loan and application routes take precedence over :id redirects', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);

    final session = _seededSession();
    final router = _buildRouter(session);
    await tester.pumpWidget(
      MaterialApp.router(theme: lwTheme(Brightness.light), routerConfig: router),
    );

    router.go('/loans/detail', extra: session.loans.first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(router.routeInformationProvider.value.uri.path, '/loans/detail');
    expect(find.byType(LoanDetailScreen), findsOneWidget);

    router.go('/loans/activity');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(router.routeInformationProvider.value.uri.path, '/loans/activity');
    expect(find.byType(MoneyInOutScreen), findsOneWidget);

    router.go('/applications/expired');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(router.routeInformationProvider.value.uri.path, '/applications/expired');
    expect(find.text('This offer has expired'), findsOneWidget);

    final declined = ApplicationRow(
      150000,
      DateTime(2026, 11, 20),
      ApplicationStatus.notApproved,
      reason: 'Income could not be confirmed.',
    );
    router.go('/applications/declined', extra: declined);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(router.routeInformationProvider.value.uri.path, '/applications/declined');
    expect(find.text('Income could not be confirmed.'), findsOneWidget);
  });
}
