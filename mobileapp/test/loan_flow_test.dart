import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/features/loan_application/application_processing_screen.dart';
import 'package:lendwise_mobile/features/loan_application/loan_offer_screen.dart';
import 'package:lendwise_mobile/features/loan_application/scam_safety_sheet.dart';

import 'support/fake_backend.dart';

const product = {
  'product_id': 'quick',
  'version': 1,
  'currency': 'UGX',
  'term_unit': 'day',
  'allowed_terms': [30],
};
const terms = {
  'product_id': 'quick',
  'product_version': 1,
  'amount': '15000',
  'term': 30,
  'term_unit': 'day',
};
const quote = {
  'principal': '15000',
  'amount_received': '15000',
  'fees': [
    {'name': 'Processing fee', 'amount': '795'},
  ],
  'total_interest': '437',
  'total_repayable': '16232',
  'monthly_interest_rate': '2.5000',
  'annual_interest_rate': '30.0000',
  'first_due_date': '2026-12-14',
  'instalments': [
    {'number': 1, 'due_date': '2026-12-14', 'amount': '16232'},
  ],
};

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('purpose, plan and statement, then only the purpose is sent', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    Map<String, dynamic>? sent;
    final backend = FakeBackend()
      ..on('POST /v1/loan-applications', (request) {
        sent = jsonDecode(request.body) as Map<String, dynamic>;
        return {'id': 'app-1', 'status': 'submitted'};
      })
      ..json('GET /v1/me/loan-applications', {'items': [], 'next_cursor': null})
      ..json('GET /v1/loan-applications/app-1', {
        'id': 'app-1',
        'status': 'submitted',
      });
    final state = backend.state();
    await signIn(backend, state);
    await tester.pumpWidget(
      routed(
        probeRouter(
          LoanOfferScreen(
            appState: state,
            request: const LoanOfferRequest(product, terms, quote),
          ),
        ),
      ),
    );
    await settle(tester);

    expect(find.text('Why do you want a loan?'), findsOneWidget);
    expect(find.text('Monthly income (UGX)'), findsNothing);
    await tester.tap(find.text('Business'));
    await settle(tester);

    expect(find.text('Repayment plan'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Next'),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -200));
    await settle(tester);
    await tester.tap(find.text('Next'));
    await settle(tester);

    expect(find.text('Pre-agreement statement'), findsOneWidget);
    expect(find.text('Business'), findsOneWidget);
    expect(find.text('UGX 16,232'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Confirm'),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Confirm'));
    await settle(tester);

    expect(sent!['applicant'], {'purpose': 'Business'});
    expect(find.byType(ApplicationProcessingScreen), findsOneWidget);
    expect(find.text('Only one step away…'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
  });

  testWidgets('processing opens the offer once staff approve', (tester) async {
    var status = 'submitted';
    final backend = FakeBackend()
      ..on(
        'GET /v1/loan-applications/app-1',
        (_) => {'id': 'app-1', 'status': status},
      )
      ..json('GET /v1/me/loan-applications', {
        'items': [],
        'next_cursor': null,
      });
    final state = backend.state();
    await signIn(backend, state);
    await tester.pumpWidget(
      routed(
        probeRouter(
          ApplicationProcessingScreen(
            appState: state,
            applicationId: 'app-1',
            interval: const Duration(seconds: 1),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await settle(tester);
    expect(find.text('Only one step away…'), findsOneWidget);

    status = 'approved';
    await tester.pump(const Duration(seconds: 1));
    await settle(tester);
    expect(find.text('at /applications/app-1'), findsOneWidget);
  });

  testWidgets('the plan steps through the allowed days and re-quotes', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final asked = <int>[];
    final backend = FakeBackend()
      ..on('POST /v1/loan-quotes', (request) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        asked.add(body['term'] as int);
        return {...quote, 'total_repayable': '17000'};
      });
    final state = backend.state();
    await signIn(backend, state);
    await tester.pumpWidget(
      routed(
        probeRouter(
          LoanOfferScreen(
            appState: state,
            request: LoanOfferRequest(
              {
                ...product,
                'allowed_terms': [30, 45, 60],
              },
              terms,
              quote,
            ),
          ),
        ),
      ),
    );
    await settle(tester);
    await tester.tap(find.text('Business'));
    await settle(tester);

    expect(find.text('30'), findsOneWidget);
    await tester.tap(find.byTooltip('More days'));
    await settle(tester);
    expect(asked, [45]);
    expect(find.text('45'), findsOneWidget);
    expect(find.text('UGX 17,000'), findsOneWidget);
    await tester.tap(find.text('60 days'));
    await settle(tester);
    expect(asked, [45, 60]);
  });

  testWidgets('the scam-safety sheet shows once per account', (tester) async {
    final backend = FakeBackend();
    final state = backend.state();
    await signIn(backend, state);
    late BuildContext ctx;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            ctx = context;
            return const SizedBox();
          },
        ),
      ),
    );
    unawaited(showScamSafetyOnce(ctx, state));
    await tester.pumpAndSettle();
    expect(find.text('Stay safe from scams'), findsOneWidget);
    expect(find.text('Never pay to get a loan'), findsOneWidget);
    await tester.tap(find.text('I understand'));
    await tester.pumpAndSettle();
    expect(find.text('Stay safe from scams'), findsNothing);

    expect(await state.scamTipsSeen, isTrue);
    unawaited(showScamSafetyOnce(ctx, state));
    await tester.pumpAndSettle();
    expect(find.text('Stay safe from scams'), findsNothing);
  });
}
