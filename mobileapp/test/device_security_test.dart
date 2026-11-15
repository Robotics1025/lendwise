import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/core/router/app_router.dart';
import 'package:lendwise_mobile/features/dashboard/profile_screen.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'support/fake_backend.dart';

/// Every key a signed-in borrower leaves on the phone.
Map<String, String> signedInStorage(String avatar) => {
  'credit_session': 'test-session-token',
  'credit_pending_commands': jsonEncode({
    'borrower-1:abc': {'key': 'k', 'at': 0},
  }),
  'avatar_path': avatar,
  'biometric_enabled': 'true',
  'welcome_seen': 'true',
};

Future<void> expectSignedOutLocally(AppState state, String avatar) async {
  expect(state.signedIn, false);
  expect(state.api.token, isNull);
  expect(await state.storage.read(key: 'credit_session'), isNull);
  expect(await state.storage.read(key: 'credit_pending_commands'), isNull);
  expect(await state.storage.read(key: 'avatar_path'), isNull);
  expect(await state.storage.read(key: 'biometric_enabled'), isNull);
  expect(File(avatar).existsSync(), false);
  expect(state.currentUser.id, '');
  expect(state.phoneNumber, '');
  expect(state.onboardingCompleted, false);
  expect(state.creditProfileCompleted, false);
  expect(state.marketingOptIn, false);
  expect(state.marketingSubscribed, false);
  expect(state.referralCode, '');
  expect(state.nextApplicationsCursor, isNull);
  expect(state.borrowingLimit, isNull);
  expect(state.limitDetails, isNull);
  expect(state.loans, isEmpty);
  expect(state.applications, isEmpty);
  expect(state.notifications.items, isEmpty);
  expect(state.pendingRoute, isNull);
  // Kept: it only decides whether the intro slides show.
  expect(await state.storage.read(key: 'welcome_seen'), 'true');
}

Future<String> tempAvatar() async {
  final dir = await Directory.systemTemp.createTemp('avatar');
  final file = File('${dir.path}/avatar.jpg')..writeAsBytesSync([1, 2, 3]);
  return file.path;
}

Future<AppState> richlySignedIn(FakeBackend backend) async {
  final state = backend.state();
  backend.json('GET /v1/me', {
    ...me(),
    'marketing_opt_in': true,
    'credit_profile_completed': true,
  });
  await state.refreshAccount();
  state
    ..marketingOptIn = true
    ..referralCode = 'FRIEND1'
    ..borrowingLimit = '100000'
    ..limitDetails = {'limit': '100000'}
    ..nextApplicationsCursor = 'cursor-2'
    ..loans = [loan()]
    ..applications = [
      {'id': 'a1'},
    ]
    ..pendingRoute = '/loans/loan-1';
  return state;
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  group('biometric lock', () {
    test('unlocked when biometric login is off', () async {
      FlutterSecureStorage.setMockInitialValues({'credit_session': 't'});
      final backend = FakeBackend()..json('GET /v1/me', me());
      final state = AppState(api: backend.api());
      await state.restoreSession();
      expect(state.signedIn, true);
      expect(state.unlocked, true);
    });

    test('locked after restoring a session with biometric login on', () async {
      FlutterSecureStorage.setMockInitialValues({
        'credit_session': 't',
        'biometric_enabled': 'true',
      });
      final backend = FakeBackend()..json('GET /v1/me', me());
      final state = AppState(api: backend.api());
      await state.restoreSession();
      expect(state.signedIn, true);
      expect(state.unlocked, false);
      state.unlock();
      expect(state.unlocked, true);
    });

    test('protected paths send a locked borrower to the lock', () {
      final state = AppState()
        ..api.token = 'session'
        ..lock();
      expect(guardRedirect(state, Uri.parse('/loans/l-1/overdue')), '/');
      expect(state.pendingRoute, '/loans/l-1/overdue');
      expect(guardRedirect(state, Uri.parse('/legal/privacy')), isNull);
      state.unlock();
      expect(guardRedirect(state, Uri.parse('/loans/l-1/overdue')), isNull);
    });

    test('signed out still goes to sign in', () {
      expect(
        guardRedirect(AppState(), Uri.parse('/dashboard/home')),
        '/auth/login',
      );
    });

    test('a push tap while locked waits for the unlock', () {
      final state = AppState()
        ..api.token = 'session'
        ..lock();
      final opened = <String>[];
      state.openRoute('/notifications', opened.add);
      expect(opened, isEmpty);
      expect(state.pendingRoute, '/notifications');
      state.unlock();
      expect(state.takePendingRoute(), '/notifications');
      expect(state.pendingRoute, isNull);
      state.openRoute('/loans/l-2', opened.add);
      expect(opened, ['/loans/l-2']);
    });

    test('re-locks after five minutes in the background', () async {
      final backend = FakeBackend();
      final state = backend.state();
      await state.setBiometricEnabled(true);
      final t0 = DateTime(2026, 11, 14, 9);
      state.appPaused(t0);
      state.appResumed(t0.add(const Duration(minutes: 4)));
      expect(state.unlocked, true);
      state.appPaused(t0);
      state.appResumed(t0.add(AppState.relockAfter));
      expect(state.unlocked, false);
    });

    test('never re-locks with biometric login off', () {
      final state = FakeBackend().state();
      final t0 = DateTime(2026, 11, 14, 9);
      state.appPaused(t0);
      state.appResumed(t0.add(const Duration(hours: 1)));
      expect(state.unlocked, true);
    });

    testWidgets('a deep link while locked opens after the fingerprint', (
      tester,
    ) async {
      FlutterSecureStorage.setMockInitialValues({
        'credit_session': 't',
        'biometric_enabled': 'true',
      });
      final backend = FakeBackend()..json('GET /v1/me', me());
      final state = AppState(api: backend.api());
      var confirmed = false;
      state.confirmIdentity = (_) async => confirmed;
      final router = AppRouter.createRouter(state);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));
      await tester.pump();
      await state.restoreSession();
      router.go('/profile/help');
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(milliseconds: 100));
      expect(router.routeInformationProvider.value.uri.path, '/');
      expect(
        find.text('Sign in with your phone number instead'),
        findsOneWidget,
      );
      confirmed = true;
      await tester.tap(find.text('Retry'));
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(milliseconds: 500));
      expect(state.unlocked, true);
      // Pushed over Home, so Back returns there.
      final stack = router.routerDelegate.currentConfiguration;
      expect(stack.matches.first.matchedLocation, '/dashboard/home');
      expect(stack.last.matchedLocation, '/profile/help');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 1));
      router.dispose();
    });
  });

  group('sign-out', () {
    for (final (label, answer) in [
      ('offline', (_) => throw http.ClientException('offline')),
      ('rejected', (_) => http.Response('{"detail":"Expired"}', 401)),
    ]) {
      test('clears everything on this phone when $label', () async {
        final avatar = await tempAvatar();
        FlutterSecureStorage.setMockInitialValues(signedInStorage(avatar));
        final backend = FakeBackend()
          ..on('POST /v1/auth/logout', answer)
          ..on('DELETE /v1/me/devices/device-token-1', answer);
        final state = await richlySignedIn(backend);
        await state.signOut();
        await expectSignedOutLocally(state, avatar);
        expect(backend.calls, contains('POST /v1/auth/logout'));
      });
    }

    test('an expired saved session clears everything too', () async {
      final avatar = await tempAvatar();
      FlutterSecureStorage.setMockInitialValues(signedInStorage(avatar));
      final backend = FakeBackend()
        ..on('GET /v1/me', (_) => http.Response('{"detail":"x"}', 401));
      final state = AppState(api: backend.api());
      await state.restoreSession();
      await expectSignedOutLocally(state, avatar);
    });

    testWidgets('Log out asks first, then signs out', (tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final backend = FakeBackend()
        ..on(
          'POST /v1/auth/logout',
          (_) => throw http.ClientException('offline'),
        );
      final state = backend.state();
      await signIn(backend, state);
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, _) => Scaffold(body: ProfileScreen(appState: state)),
          ),
          GoRoute(
            path: '/auth/login',
            builder: (_, _) => const Scaffold(body: Text('at login')),
          ),
        ],
      );
      await tester.pumpWidget(routed(router));
      await settle(tester);
      await tester.scrollUntilVisible(
        find.text('Log out'),
        150,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Log out'));
      await settle(tester);
      expect(find.text('Log out of LendWise?'), findsOneWidget);
      expect(state.signedIn, true);
      await tester.tap(find.widgetWithText(FilledButton, 'Log out'));
      await settle(tester);
      expect(state.signedIn, false);
      expect(find.text('at login'), findsOneWidget);
    });
  });

  group('pending idempotency keys', () {
    const body = {'amount': '100000'};
    String expectedName(String account) =>
        '$account:${sha256.convert(utf8.encode('POST|/v1/me/loan-applications|${jsonEncode(body)}'))}';

    Future<Map<String, dynamic>> pending(AppState state) async {
      final raw = await state.storage.read(key: 'credit_pending_commands');
      return raw == null ? {} : jsonDecode(raw) as Map<String, dynamic>;
    }

    Future<AppState> account(
      FakeBackend backend, {
      String id = 'borrower-1',
    }) async {
      final state = backend.state();
      backend.json('GET /v1/me', {...me(), 'id': id});
      await state.refreshAccount();
      return state;
    }

    Future<Object?> submit(AppState state) => state.api
        .request(
          'POST',
          '/v1/me/loan-applications',
          body: body,
          idempotent: true,
        )
        .then<Object?>((v) => v, onError: (Object e) => e);

    test('stored by account and hash, never the token or body', () async {
      final backend = FakeBackend()
        ..on(
          'POST /v1/me/loan-applications',
          (_) => throw http.ClientException('offline'),
        );
      final state = await account(backend);
      await submit(state);
      final raw = await state.storage.read(key: 'credit_pending_commands');
      expect(raw, isNot(contains('test-session-token')));
      expect(raw, isNot(contains('100000')));
      expect((await pending(state)).keys, [expectedName('borrower-1')]);
    });

    test('same key after a restart for the same account only', () async {
      final keys = <String?>[];
      final backend = FakeBackend()
        ..on('POST /v1/me/loan-applications', (request) {
          keys.add(request.headers['Idempotency-Key']);
          throw http.ClientException('offline');
        });
      await submit(await account(backend));
      final restarted = await account(backend);
      restarted.api.token = 'a-new-session-token';
      await submit(restarted);
      await submit(await account(backend, id: 'borrower-2'));
      expect(keys[0], keys[1]);
      expect(keys[2], isNot(keys[0]));
    });

    for (final status in [201, 409, 422]) {
      test('removed after a definitive $status', () async {
        final backend = FakeBackend()
          ..on(
            'POST /v1/me/loan-applications',
            (_) => http.Response('{"detail":"done"}', status),
          );
        final state = await account(backend);
        await submit(state);
        expect(await pending(state), isEmpty);
      });
    }

    test('kept after a 503 so the retry is safe', () async {
      final backend = FakeBackend()
        ..on(
          'POST /v1/me/loan-applications',
          (_) => http.Response('{"detail":"busy"}', 503),
        );
      final state = await account(backend);
      await submit(state);
      expect(await pending(state), hasLength(1));
    });

    test('expires after 24 hours', () async {
      final keys = <String?>[];
      final backend = FakeBackend()
        ..on('POST /v1/me/loan-applications', (request) {
          keys.add(request.headers['Idempotency-Key']);
          throw http.ClientException('offline');
        });
      final state = await account(backend);
      var now = DateTime(2026, 11, 14, 9);
      state.clock = () => now;
      await submit(state);
      now = now.add(const Duration(hours: 23));
      await submit(
        await account(backend)
          ..clock = () => now,
      );
      now = now.add(const Duration(hours: 2));
      await submit(
        await account(backend)
          ..clock = () => now,
      );
      expect(keys[1], keys[0]);
      expect(keys[2], isNot(keys[0]));
    });

    test('old entries holding the token are dropped', () async {
      FlutterSecureStorage.setMockInitialValues({
        'credit_pending_commands': jsonEncode({
          'https://api:test-session-token:POST:/x:{}': 'old-key',
        }),
      });
      final backend = FakeBackend()
        ..on(
          'POST /v1/me/loan-applications',
          (_) => throw http.ClientException('offline'),
        );
      final state = await account(backend);
      await submit(state);
      final raw = await state.storage.read(key: 'credit_pending_commands');
      expect(raw, isNot(contains('test-session-token')));
    });
  });

  group('marketing consent', () {
    test('onboarding keeps the saved choice after a restart', () async {
      final backend = FakeBackend();
      final state = backend.state();
      backend.json('GET /v1/me', {...me(), 'marketing_opt_in': true});
      await state.refreshAccount();
      expect(state.marketingOptIn, false);
      expect(state.onboardingMarketingConsent, true);
    });

    test('a change made in this flow wins', () async {
      final backend = FakeBackend();
      final state = backend.state();
      backend.json('GET /v1/me', {...me(), 'marketing_opt_in': true});
      await state.refreshAccount();
      state.toggleMarketingOptIn();
      expect(state.marketingOptIn, true);
      state.toggleMarketingOptIn();
      expect(state.onboardingMarketingConsent, false);
    });
  });

  group('first offer', () {
    test('seen is remembered per account', () async {
      final backend = FakeBackend();
      final state = backend.state();
      await signIn(backend, state);
      expect(await state.firstOfferSeen, false);
      await state.markFirstOfferSeen();
      expect(await state.firstOfferSeen, true);
      expect(
        await state.storage.read(key: 'first_offer_seen:borrower-1'),
        isNotNull,
      );
      backend.json('GET /v1/me', {...me(), 'id': 'borrower-2'});
      await state.refreshAccount();
      expect(await state.firstOfferSeen, false);
    });
  });

  test('Android backups leave the phone data out', () {
    final manifest = File('android/app/src/main/AndroidManifest.xml')
        .readAsStringSync();
    expect(manifest, contains('android:allowBackup="false"'));
    expect(
      manifest,
      contains('android:dataExtractionRules="@xml/data_extraction_rules"'),
    );
    final rules = File('android/app/src/main/res/xml/data_extraction_rules.xml')
        .readAsStringSync();
    expect(rules, contains('<cloud-backup'));
    expect(rules, contains('<device-transfer'));
  });
}
