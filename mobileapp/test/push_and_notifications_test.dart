import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/core/router/deep_links.dart';
import 'package:lendwise_mobile/data/push_messaging.dart';
import 'package:lendwise_mobile/features/notifications/push_prompt.dart';

import 'support/fake_backend.dart';

class FakePush implements PushMessaging {
  bool allowed;
  String? current;
  FakePush({this.allowed = true, this.current = 'device-token-1'});

  @override
  Future<void> start({
    required void Function(String route) open,
    required void Function() received,
    required void Function(String token) tokenChanged,
  }) async {}

  @override
  Future<bool> get permitted async => allowed;

  @override
  Future<bool> requestPermission() async => allowed = true;

  @override
  Future<String?> token() async => current;

  @override
  Future<void> deleteToken() async => current = null;
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  group('notification routes', () {
    test('follow in-app routes only', () {
      expect(notificationRoute({'route': '/loans/abc'}), '/loans/abc');
      expect(notificationRoute({'route': 'https://evil.test'}), isNull);
      expect(notificationRoute({'route': '//evil.test/x'}), isNull);
      expect(
        notificationRoute({'route': 'lendwise://app/credit/level'}),
        '/credit/level',
      );
      expect(notificationRoute({'route': '/../etc'}), isNull);
    });

    test('fall back to the loan or application named in the data', () {
      expect(notificationRoute({'loan_id': 'l-1'}), '/loans/l-1');
      expect(notificationRoute({'application_id': 'a-1'}), '/applications/a-1');
      expect(notificationRoute({'loan_id': '../x'}), isNull);
      expect(notificationRoute({}), isNull);
      expect(notificationRoute(null), isNull);
    });
  });

  group('inbox', () {
    test('is empty, not broken, before the API ships', () async {
      final backend = FakeBackend();
      final state = backend.state();
      await state.notifications.refresh();
      expect(state.notifications.items, isEmpty);
      expect(state.notifications.unreadCount, 0);
      expect(state.notifications.error, isNull);
    });

    test('marks one and all read', () async {
      final backend = FakeBackend()
        ..json('GET /v1/me/notifications', {
          'items': [
            {
              'id': 'n1',
              'kind': 'x',
              'title': 'A',
              'body': 'a',
              'data': {},
              'created_at': '2026-11-10T10:00:00Z',
              'read_at': null,
            },
            {
              'id': 'n2',
              'kind': 'x',
              'title': 'B',
              'body': 'b',
              'data': {},
              'created_at': '2026-11-09T10:00:00Z',
              'read_at': null,
            },
          ],
          'next_cursor': null,
          'unread_count': 2,
        })
        ..json('POST /v1/me/notifications/n1/read', null)
        ..json('POST /v1/me/notifications/read-all', null);
      final inbox = backend.state().notifications;
      await inbox.refresh();
      expect(inbox.unreadCount, 2);
      await inbox.markRead('n1');
      expect(inbox.unreadCount, 1);
      expect(inbox.items.first['read_at'], isNotNull);
      await inbox.markAllRead();
      expect(inbox.unreadCount, 0);
      expect(backend.calls, contains('POST /v1/me/notifications/read-all'));
    });
  });

  group('device registration', () {
    test('sends the token after sign-in and removes it on sign-out', () async {
      final backend = FakeBackend()
        ..json('POST /v1/me/devices', null)
        ..json('DELETE /v1/me/devices/device-token-1', null)
        ..json('POST /v1/auth/logout', null);
      final state = backend.state(push: FakePush());
      await signIn(backend, state);
      await state.registerDevice();
      final register = backend.requests.firstWhere(
        (r) => r.url.path == '/v1/me/devices',
      );
      expect(jsonDecode(register.body), {
        'token': 'device-token-1',
        'platform': 'android',
      });
      await state.signOut();
      expect(backend.calls, contains('DELETE /v1/me/devices/device-token-1'));
      expect(state.signedIn, false);
    });

    test(
      'skips registration until the borrower allows notifications',
      () async {
        final backend = FakeBackend();
        final state = backend.state(push: FakePush(allowed: false));
        await state.registerDevice();
        expect(backend.calls, isNot(contains('POST /v1/me/devices')));
      },
    );

    test('a missing devices endpoint does not break sign-in', () async {
      final backend = FakeBackend();
      final state = backend.state(push: FakePush());
      await state.registerDevice();
      expect(state.signedIn, true);
    });
  });

  testWidgets('after the first application, explains once then asks', (
    tester,
  ) async {
    final backend = FakeBackend()..json('POST /v1/me/devices', null);
    final push = FakePush(allowed: false);
    final state = backend.state(push: push);
    await tester.pumpWidget(
      themed(
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => maybeAskForPush(context, state),
              child: const Text('applied'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('applied'));
    await settle(tester);
    expect(find.text('Know the moment we decide'), findsOneWidget);
    await tester.tap(find.text('Turn on notifications'));
    await settle(tester);
    expect(push.allowed, true);
    expect(backend.calls, contains('POST /v1/me/devices'));
    await tester.tap(find.text('applied'));
    await settle(tester);
    expect(find.text('Know the moment we decide'), findsNothing);
  });
}
