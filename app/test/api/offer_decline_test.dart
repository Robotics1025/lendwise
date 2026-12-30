import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/api/backend.dart';
import 'package:lendwise_mobile/api/borrow_api.dart';
import 'package:lendwise_mobile/api/credit_api.dart';
import 'package:lendwise_mobile/api/phone_auth.dart';
import 'package:lendwise_mobile/api/sync.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart';
import 'package:lendwise_mobile/screens/borrow/borrow_status_screens.dart';
import 'package:lendwise_mobile/screens/borrow/offer_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';

class _NoopPhoneAuth implements PhoneAuthentication {
  @override
  Future<String> confirm(String verificationId, String code) async => '';

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {}
}

class _FakeBorrowGateway extends DevBorrowGateway {
  _FakeBorrowGateway({this.error});

  final Object? error;
  final List<String> declinedIds = [];

  @override
  Future<void> declineOffer(String applicationId) async {
    declinedIds.add(applicationId);
    if (error != null) throw error!;
  }
}

Backend _mockBackend(Future<http.Response> Function(http.Request req) handler) {
  final api = CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient(handler),
  )
    ..token = 'tok-test'
    ..account = 'acc-1';
  return Backend(api: api, phone: _NoopPhoneAuth());
}

Future<http.Response> _syncHandler(http.Request req, {required String appStatus}) async {
  switch (req.url.path) {
    case '/v1/me':
      return http.Response(
        jsonEncode({
          'id': 'acc-1',
          'phone_number': '+256701648706',
          'display_name': 'Ruth Atim',
          'identity_status': 'verified',
        }),
        200,
      );
    case '/v1/me/loan-applications':
      return http.Response(
        jsonEncode({
          'items': [
            {
              'id': 'app-42',
              'amount': '200000',
              'status': appStatus,
              'submitted_at': '2026-11-20T10:00:00Z',
              'decision': {'decided_at': '2026-11-20T10:05:00Z'},
            },
          ],
        }),
        200,
      );
    case '/v1/me/loans':
      return http.Response(jsonEncode([]), 200);
    case '/v1/me/identity':
      return http.Response(
        jsonEncode({
          'nin_masked': 'CM****1234',
          'submitted_at': '2026-11-19T08:00:00Z',
          'decided_at': '2026-11-19T09:00:00Z',
          'date_of_birth': '1995-05-01',
        }),
        200,
      );
    case '/v1/me/borrowing-limit':
      return http.Response(
        jsonEncode({
          'limit': '300000',
          'level': 2,
          'levels': [
            {'level': 1, 'limit': '100000'},
            {'level': 2, 'limit': '300000'},
          ],
        }),
        200,
      );
    case '/v1/me/notifications':
      return http.Response(jsonEncode({'items': []}), 200);
    default:
      return http.Response(jsonEncode({'error': 'not_found'}), 404);
  }
}

Session _sessionWithOffer() {
  final now = DateTime(2026, 11, 20, 12);
  return Session()
    ..phone = '+256701648706'
    ..fullName = 'Ruth Atim'
    ..idConfirmed = true
    ..identityStatus = 'verified'
    ..requestRef = 'app-42'
    ..home = HomeStates.offerReady
    ..applications = [
      ApplicationRow(200000, now, ApplicationStatus.offerReady, reference: 'app-42'),
    ]
    ..offer = LoanOffer(
      amount: 200000,
      interest: 10000,
      dueDate: now.add(const Duration(days: 14)),
      payoutLabel: 'MTN 0701 648 706',
      network: 'MTN',
      expiresAt: now.add(const Duration(days: 1)),
    );
}

Future<GoRouter> _pumpOfferRouter(
  WidgetTester tester, {
  required Session session,
  required BorrowGateway gateway,
  Backend? backend,
}) async {
  tester.view.physicalSize = const Size(390 * 3, 844 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);

  final router = createRouter(
    AuthFlow(DevAuthGateway()),
    session,
    VerifyFlow(DevVerifyGateway()),
    BorrowFlow(gateway),
    backend: backend,
  );
  await tester.pumpWidget(
    MaterialApp.router(theme: lwTheme(Brightness.light), routerConfig: router),
  );
  router.go('/offer');
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pump(const Duration(milliseconds: 400));
  return router;
}

Future<void> _confirmDecline(WidgetTester tester) async {
  await tester.tap(find.text('Decline offer'));
  await tester.pumpAndSettle();
  expect(find.text('Decline this offer?'), findsOneWidget);
  final confirmInSheet = find.descendant(
    of: find.byType(BottomSheet),
    matching: find.text('Decline offer'),
  );
  expect(confirmInSheet, findsOneWidget);
  // Ensure we actually tap the sheet button, not the barrier.
  await tester.tap(confirmInSheet);
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 900));
  await tester.pumpAndSettle();
  expect(
    find.text('Decline this offer?'),
    findsNothing,
    reason: 'Sheet should have closed after tapping confirm',
  );
  expect(
    find.text('Declining offer…'),
    findsNothing,
    reason: 'Working dialog should have closed',
  );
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

  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  tearDown(() => activeBackend = null);

  test('ApiBorrowGateway.declineOffer posts with Idempotency-Key header', () async {
    http.Request? captured;
    final backend = _mockBackend((req) async {
      captured = req;
      return http.Response(jsonEncode({'status': 'offer_declined'}), 200);
    });

    await ApiBorrowGateway(backend).declineOffer('app-42');

    expect(captured, isNotNull);
    expect(captured!.method, 'POST');
    expect(captured!.url.path, '/v1/loan-applications/app-42/offer/decline');
    expect(captured!.headers['Idempotency-Key'], isNotEmpty);
    expect(captured!.headers['Authorization'], 'Bearer tok-test');
  });

  test('ApiBorrowGateway.declineOffer rejects empty applicationId without calling API', () async {
    var called = false;
    final backend = _mockBackend((_) async {
      called = true;
      return http.Response('{}', 200);
    });

    await expectLater(
      ApiBorrowGateway(backend).declineOffer(''),
      throwsA(isA<ApiException>()),
    );
    expect(called, isFalse);
  });

  test('DevBorrowGateway.declineOffer is a no-op', () async {
    await expectLater(DevBorrowGateway().declineOffer('app-42'), completes);
  });

  test('syncSession handles offer_declined as closed and clears stale offer', () async {
    final session = _sessionWithOffer();
    final backend = _mockBackend((req) => _syncHandler(req, appStatus: 'offer_declined'));

    await syncSession(session, backend);

    expect(session.applications, hasLength(1));
    expect(session.applications.first.status, ApplicationStatus.expired);
    expect(session.offer, isNull);
    expect(session.home, same(HomeStates.ready));
    expect(session.live, isTrue);
  });

  testWidgets('onDecline error shows failure and does not clear offer or navigate', (tester) async {
    final session = _sessionWithOffer();
    final gateway = _FakeBorrowGateway(error: const ApiException('Server unavailable', 503));
    final router = await _pumpOfferRouter(tester, session: session, gateway: gateway);

    await _confirmDecline(tester);

    expect(gateway.declinedIds, ['app-42']);
    expect(find.text('Could not decline'), findsOneWidget);
    expect(find.text('Server unavailable'), findsOneWidget);
    expect(session.offer, isNotNull);
    expect(session.applications.first.status, ApplicationStatus.offerReady);
    expect(session.home, same(HomeStates.offerReady));
    expect(router.routeInformationProvider.value.uri.path, '/offer');
  });

  testWidgets('onDecline success in dev mode clears offer and navigates home', (tester) async {
    final session = _sessionWithOffer();
    final gateway = _FakeBorrowGateway();
    final router = await _pumpOfferRouter(tester, session: session, gateway: gateway);

    await _confirmDecline(tester);

    expect(gateway.declinedIds, ['app-42']);
    expect(session.offer, isNull);
    expect(session.applications.first.status, ApplicationStatus.expired);
    expect(session.home, same(HomeStates.ready));
    expect(router.routeInformationProvider.value.uri.path, '/home');
  });

  testWidgets('onDecline success when live resyncs session and navigates home', (tester) async {
    final session = _sessionWithOffer()..live = true;
    final gateway = _FakeBorrowGateway();
    final requestedPaths = <String>[];
    final backend = _mockBackend((req) {
      requestedPaths.add(req.url.path);
      return _syncHandler(req, appStatus: 'offer_declined');
    });
    activeBackend = backend;

    final router = await _pumpOfferRouter(
      tester,
      session: session,
      gateway: gateway,
      backend: backend,
    );

    await _confirmDecline(tester);

    expect(gateway.declinedIds, ['app-42']);
    expect(requestedPaths, contains('/v1/me/loan-applications'));
    expect(session.offer, isNull);
    expect(session.applications.first.status, ApplicationStatus.expired);
    expect(session.home, same(HomeStates.ready));
    expect(router.routeInformationProvider.value.uri.path, '/home');
  });
}
