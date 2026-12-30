import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/api/backend.dart';
import 'package:lendwise_mobile/api/credit_api.dart';
import 'package:lendwise_mobile/api/phone_auth.dart';
import 'package:lendwise_mobile/api/sync.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/borrow_flow.dart';
import 'package:lendwise_mobile/flow/home_live.dart';
import 'package:lendwise_mobile/flow/session.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/router.dart' show AutoRedirectStatus, watchDecisions;
import 'package:lendwise_mobile/screens/account/level_screen.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/repay/celebration_screen.dart';

class _InstantVerifyGateway extends DevVerifyGateway {
  @override
  Future<bool> identityDecision() async => true;
}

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

Backend _mockBackend(Future<http.Response> Function(http.Request req) handler) {
  final api = CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient(handler),
  )
    ..token = 'tok-test'
    ..account = 'acc-1';
  return Backend(api: api, phone: _NoopPhoneAuth());
}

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

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('Session defaults to empty levelLimits with no dummy amounts', () {
    final session = Session();
    expect(session.levelLimits, isEmpty);
    expect(session.pendingLevelUp, isNull);
  });

  test('syncSession fetches borrowing-limit when unverified and keeps limit at 0', () async {
    final requestedPaths = <String>[];
    final session = Session();
    final backend = _mockBackend((req) async {
      requestedPaths.add(req.url.path);
      return switch (req.url.path) {
        '/v1/me' => http.Response(
            jsonEncode({
              'id': 'acc-1',
              'phone_number': '+256701648706',
              'identity_status': 'not_started',
            }),
            200,
          ),
        '/v1/me/loan-applications' => http.Response(jsonEncode({'items': []}), 200),
        '/v1/me/loans' => http.Response(jsonEncode([]), 200),
        '/v1/me/identity' => http.Response('{"detail":"not started"}', 404),
        '/v1/me/borrowing-limit' => http.Response(
            jsonEncode({
              'level': 1,
              'limit': '50000',
              'how_to_increase': 'Repay on time to unlock Level 2.',
              'levels': [
                {'level': 3, 'limit': '300000'},
                {'level': 1, 'limit': '50000'},
                {'level': 2, 'limit': '150000'},
              ],
            }),
            200,
          ),
        '/v1/me/referrals' => http.Response(jsonEncode({'invite_code': 'LW-TEST26'}), 200),
        '/v1/me/notifications' => http.Response(jsonEncode({'items': []}), 200),
        _ => http.Response('{}', 404),
      };
    });

    await syncSession(session, backend);

    expect(requestedPaths, contains('/v1/me/borrowing-limit'));
    expect(session.levelLimits, [50000, 150000, 300000]);
    expect(session.level, 1);
    expect(session.limit, 0);
    expect(session.howToIncrease, 'Repay on time to unlock Level 2.');
    expect(session.pendingLevelUp, isNull);
    expect(session.live, isTrue);
    expect(await backend.seenLevel('+256701648706'), isNull);
  });

  test('syncSession seeds seen level silently on first login then detects level-up', () async {
    var apiLevel = 1;
    var apiLimit = '50000';
    final backend = _mockBackend((req) async {
      return switch (req.url.path) {
        '/v1/me' => http.Response(
            jsonEncode({
              'id': 'acc-1',
              'phone_number': '+256701648706',
              'display_name': 'Ruth Atim',
              'identity_status': 'verified',
            }),
            200,
          ),
        '/v1/me/loan-applications' => http.Response(jsonEncode({'items': []}), 200),
        '/v1/me/loans' => http.Response(jsonEncode([]), 200),
        '/v1/me/identity' => http.Response(
            jsonEncode({'nin_masked': 'CF****1234', 'date_of_birth': '1995-05-01'}),
            200,
          ),
        '/v1/me/borrowing-limit' => http.Response(
            jsonEncode({
              'level': apiLevel,
              'limit': apiLimit,
              'levels': [
                {'level': 1, 'limit': '50000'},
                {'level': 2, 'limit': '150000'},
                {'level': 3, 'limit': '300000'},
              ],
            }),
            200,
          ),
        '/v1/me/referrals' => http.Response(jsonEncode({'invite_code': 'LW-TEST26'}), 200),
        '/v1/me/notifications' => http.Response(jsonEncode({'items': []}), 200),
        _ => http.Response('{}', 404),
      };
    });

    final session = Session();
    await syncSession(session, backend);
    expect(session.pendingLevelUp, isNull);
    expect(await backend.seenLevel('+256701648706'), 1);

    apiLevel = 2;
    apiLimit = '150000';
    await syncSession(session, backend);
    final event = session.pendingLevelUp;
    expect(event, isNotNull);
    expect(event!.levelBefore, 1);
    expect(event.levelAfter, 2);
    expect(event.limitAfter, 150000);
    expect(event.totalLevels, 3);
    expect(session.takePendingLevelUp(), same(event));
    expect(session.pendingLevelUp, isNull);
  });

  test('liveHome handles empty levelLimits without claiming highest level', () {
    final session = Session()
      ..live = true
      ..home = HomeStates.ready
      ..level = 1
      ..limit = 50000
      ..levelLimits = const [];

    final view = liveHome(session);
    expect(view.totalLevels, 0);
    expect(view.levelNote, isNot(contains('highest level')));
  });

  testWidgets('MyLevelScreen handles empty limits cleanly without dummy data', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    await t.pumpWidget(
      _wrap(
        MyLevelScreen(
          level: 1,
          progressToNext: 0,
          dueLabel: null,
          limits: const [],
          isLoading: true,
          onBack: () {},
          onRepay: () {},
        ),
      ),
    );
    await t.pump();

    expect(find.text('Borrowing levels are loading from LendWise…'), findsOneWidget);
    expect(find.textContaining('100,000'), findsNothing);
    expect(find.textContaining('200,000'), findsNothing);
    expect(find.textContaining('400,000'), findsNothing);

    await t.pumpWidget(
      _wrap(
        MyLevelScreen(
          level: 1,
          progressToNext: 0,
          dueLabel: null,
          limits: const [],
          isLoading: false,
          onBack: () {},
          onRepay: () {},
        ),
      ),
    );
    await t.pump();

    expect(find.text('Borrowing levels aren’t available yet.'), findsOneWidget);
    expect(find.textContaining('100,000'), findsNothing);
  });

  testWidgets('PaymentCelebrationScreen renders dynamic totalLevels, transition pill, and limit', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    await t.pumpWidget(
      _wrap(
        PaymentCelebrationScreen(
          paid: 50583,
          left: 0,
          loanClosed: true,
          levelBefore: 1,
          levelAfter: 2,
          limitAfter: 200000,
          totalLevels: 3,
          onDone: () {},
        ),
      ),
    );
    await t.pump(const Duration(milliseconds: 1000));
    await t.pump(const Duration(milliseconds: 2200));
    await t.pump(const Duration(milliseconds: 1500));
    await t.pumpAndSettle();

    expect(find.text('LEVEL UP!'), findsOneWidget);
    expect(find.text('Level 1  →  Level 2'), findsOneWidget);
    expect(find.text('UGX 200,000'), findsOneWidget);
    expect(find.text('You moved from Level 1 to Level 2.'), findsOneWidget);
  });

  testWidgets('showLevelUpPopup renders transition, limit, and handles View my level', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    var sawLevel = 0;
    await t.pumpWidget(
      _wrap(
        Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => showLevelUpPopup(
                  context,
                  levelBefore: 1,
                  levelAfter: 2,
                  limitAfter: 200000,
                  totalLevels: 4,
                  onSeeLevel: () => sawLevel++,
                ),
                child: const Text('Open popup'),
              ),
            ),
          ),
        ),
      ),
    );

    await t.tap(find.text('Open popup'));
    await t.pump();
    await t.pumpAndSettle();

    expect(find.text('LEVEL UP!'), findsOneWidget);
    expect(find.text('Level 1  →  Level 2'), findsOneWidget);
    expect(find.text('UGX 200,000'), findsOneWidget);
    expect(find.text('Awesome!'), findsOneWidget);
    expect(find.text('View my level'), findsOneWidget);

    await t.tap(find.text('View my level'));
    await t.pumpAndSettle();
    expect(sawLevel, 1);
    expect(find.text('LEVEL UP!'), findsNothing);
  });

  test('watchDecisions sets identityStatus verified and limit from levelLimits when ID clears', () async {
    final session = Session()
      ..live = true
      ..level = 1
      ..limit = 0
      ..levelLimits = const [100000, 220000, 400000]
      ..identityStatus = 'pending';
    final verify = VerifyFlow(_InstantVerifyGateway());
    final borrow = BorrowFlow(DevBorrowGateway());
    watchDecisions(session, verify, borrow);

    session.update(home: HomeStates.idChecking);
    await Future<void>.delayed(Duration.zero);
    await Future<void>.delayed(Duration.zero);

    expect(session.home, same(HomeStates.ready));
    expect(session.identityStatus, 'verified');
    expect(session.idConfirmed, isTrue);
    expect(session.limit, 100000);
  });

  testWidgets('AutoRedirectStatus triggers onRedirect automatically after delay', (t) async {
    var redirects = 0;
    await t.pumpWidget(
      _wrap(
        AutoRedirectStatus(
          delay: const Duration(milliseconds: 500),
          onRedirect: () => redirects++,
          child: const Scaffold(body: Text('Under review')),
        ),
      ),
    );
    expect(redirects, 0);
    await t.pump(const Duration(milliseconds: 499));
    expect(redirects, 0);
    await t.pump(const Duration(milliseconds: 1));
    expect(redirects, 1);
  });
}
