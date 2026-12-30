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
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart';
import 'package:lendwise_mobile/screens/borrow/borrow_status_screens.dart';
import 'package:lendwise_mobile/screens/borrow/offer_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/loans/loans_screens.dart';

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
  final List<String> acceptedIds = [];

  @override
  Future<void> acceptOffer(String reference) async {
    acceptedIds.add(reference);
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

Map<String, dynamic> _appJson(String status) => {
      'id': 'app-42',
      'amount': '100000',
      'status': status,
      'submitted_at': '2026-12-30T19:00:00Z',
      'offer': {
        'quote': {'total_repayable': '115000', 'principal': '100000'},
        'confirmation_text_required': 'I accept',
        'expires_at': '2026-12-31T19:00:00Z',
      },
    };

Session _sessionWithOffer() {
  final now = DateTime(2026, 12, 30, 12);
  return Session()
    ..phone = '+256701648706'
    ..fullName = 'Specimen Testuser'
    ..idConfirmed = true
    ..identityStatus = 'verified'
    ..requestRef = 'app-42'
    ..home = HomeStates.offerReady
    ..applications = [
      ApplicationRow(100000, now, ApplicationStatus.offerReady, reference: 'app-42'),
    ]
    ..offer = LoanOffer(
      amount: 100000,
      interest: 15000,
      dueDate: now.add(const Duration(days: 14)),
      payoutLabel: 'Airtel 0701 648 706',
      network: 'Airtel',
      expiresAt: now.add(const Duration(days: 1)),
    );
}

Future<GoRouter> _pumpRouter(
  WidgetTester tester, {
  required Session session,
  required BorrowGateway gateway,
  Backend? backend,
  String location = '/offer',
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
  router.go(location);
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pump(const Duration(milliseconds: 400));
  return router;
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

  test('ApiBorrowGateway.acceptOffer posts with Idempotency-Key and skips second POST once accepted', () async {
    var postCount = 0;
    var remoteStatus = 'approved';
    http.Request? capturedPost;
    final backend = _mockBackend((req) async {
      if (req.method == 'GET' && req.url.path == '/v1/me/loan-applications') {
        return http.Response(jsonEncode({'items': [_appJson(remoteStatus)]}), 200);
      }
      if (req.method == 'POST' && req.url.path == '/v1/loan-applications/app-42/offer/acceptance') {
        postCount++;
        capturedPost = req;
        remoteStatus = 'offer_accepted';
        return http.Response(jsonEncode(_appJson(remoteStatus)), 200);
      }
      return http.Response('{}', 404);
    });

    final gateway = ApiBorrowGateway(backend);
    await gateway.acceptOffer('app-42');

    expect(postCount, 1);
    expect(capturedPost, isNotNull);
    expect(capturedPost!.headers['Idempotency-Key'], isNotEmpty);
    expect(gateway.application?['status'], 'offer_accepted');

    await gateway.acceptOffer('app-42');
    expect(postCount, 1);
  });

  test('ApiBorrowGateway.acceptOffer returns cleanly without POSTing when status is already offer_accepted', () async {
    var postCount = 0;
    final backend = _mockBackend((req) async {
      if (req.method == 'GET' && req.url.path == '/v1/me/loan-applications') {
        return http.Response(jsonEncode({'items': [_appJson('offer_accepted')]}), 200);
      }
      if (req.method == 'POST') {
        postCount++;
      }
      return http.Response('{}', 500);
    });

    final gateway = ApiBorrowGateway(backend);
    await gateway.acceptOffer('app-42');

    expect(postCount, 0);
    expect(gateway.application?['status'], 'offer_accepted');
  });

  test('ApiBorrowGateway.acceptOffer recovers on 409 when re-fetch confirms offer_accepted and rethrows when expired', () async {
    var remoteStatus = 'approved';
    final backend = _mockBackend((req) async {
      if (req.method == 'GET' && req.url.path == '/v1/me/loan-applications') {
        return http.Response(jsonEncode({'items': [_appJson(remoteStatus)]}), 200);
      }
      if (req.method == 'POST' && req.url.path == '/v1/loan-applications/app-42/offer/acceptance') {
        remoteStatus = 'offer_accepted';
        return http.Response(
          jsonEncode({'error': 'state_conflict', 'detail': 'has no open offer (offer_accepted)'}),
          409,
        );
      }
      return http.Response('{}', 404);
    });

    final gateway = ApiBorrowGateway(backend)
      ..application = _appJson('approved');
    await gateway.acceptOffer('app-42');
    expect(gateway.application?['status'], 'offer_accepted');

    var expiredStatus = 'approved';
    final expiredBackend = _mockBackend((req) async {
      if (req.method == 'GET' && req.url.path == '/v1/me/loan-applications') {
        return http.Response(jsonEncode({'items': [_appJson(expiredStatus)]}), 200);
      }
      if (req.method == 'POST' && req.url.path == '/v1/loan-applications/app-42/offer/acceptance') {
        expiredStatus = 'offer_expired';
        return http.Response(
          jsonEncode({'error': 'state_conflict', 'detail': 'offer expired'}),
          409,
        );
      }
      return http.Response('{}', 404);
    });

    final expiredGateway = ApiBorrowGateway(expiredBackend)
      ..application = _appJson('approved');
    await expectLater(
      expiredGateway.acceptOffer('app-42'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 409)),
    );
  });

  testWidgets('accepting offer in live mode clears offer, sets moneyOnWay, and keeps it if Track payout sync fails', (tester) async {
    final session = _sessionWithOffer()..live = true;
    final gateway = _FakeBorrowGateway();
    final backend = _mockBackend((_) async => http.Response('{"error":"unavailable"}', 503));
    activeBackend = backend;

    final router = await _pumpRouter(
      tester,
      session: session,
      gateway: gateway,
      backend: backend,
    );

    await tester.tap(find.text('Accept offer'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Accept and get money'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 900));
    await tester.pumpAndSettle();

    expect(gateway.acceptedIds, ['app-42']);
    expect(session.offer, isNull);
    expect(session.applications.first.status, ApplicationStatus.received);
    expect(session.home, same(HomeStates.moneyOnWay));
    expect(router.routeInformationProvider.value.uri.path, '/offer/accepted');
    expect(find.textContaining('UGX 100,000'), findsOneWidget);
    expect(find.textContaining('Airtel'), findsOneWidget);

    await tester.tap(find.text('Track payout'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 900));
    await tester.pumpAndSettle();

    expect(router.routeInformationProvider.value.uri.path, '/home');
    expect(session.offer, isNull);
    expect(session.home, same(HomeStates.moneyOnWay));
  });

  testWidgets('/offer redirects away when session.offer is null', (tester) async {
    final session = Session()
      ..phone = '+256701648706'
      ..idConfirmed = true
      ..identityStatus = 'verified'
      ..home = HomeStates.ready;
    final router = await _pumpRouter(
      tester,
      session: session,
      gateway: _FakeBorrowGateway(),
      location: '/offer',
    );
    expect(router.routeInformationProvider.value.uri.path, '/home');

    final loanSession = Session()
      ..phone = '+256701648706'
      ..idConfirmed = true
      ..identityStatus = 'verified'
      ..home = HomeStates.moneyOnWay
      ..loans = [
        Loan(
          reference: 'app-42',
          amount: 100000,
          interest: 15000,
          repaid: 0,
          dueDate: DateTime(2027, 1, 13),
          startDate: DateTime(2026, 12, 30),
          payoutLabel: 'Airtel 0701 648 706',
          purpose: 'Business',
          stage: LoanStage.sending,
        ),
      ];
    final loanRouter = await _pumpRouter(
      tester,
      session: loanSession,
      gateway: _FakeBorrowGateway(),
      location: '/offer',
    );
    expect(loanRouter.routeInformationProvider.value.uri.path, '/loans');
  });
}
