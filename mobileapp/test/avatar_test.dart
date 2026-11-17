import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:lendwise_mobile/data/avatar_store.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/features/dashboard/profile_screen.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'support/fake_backend.dart';

/// Bytes that stand in for a JPEG; the fake API never decodes them.
final photoV1 = Uint8List.fromList([0xff, 0xd8, 0xff, 1, 1, 1]);
final photoV2 = Uint8List.fromList([0xff, 0xd8, 0xff, 2, 2, 2]);

/// A 1x1 PNG, so `MemoryImage` can decode it in widget tests.
final tinyPng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
);

http.Response jpeg(Uint8List bytes) =>
    http.Response.bytes(bytes, 200, headers: {'content-type': 'image/jpeg'});

Map<String, dynamic> uploaded(int version) => {
  'version': version,
  'updated_at': '2026-11-14T09:00:00+00:00',
  'width': 512,
  'height': 512,
};

AppState withMemoryCache(FakeBackend backend, MemoryAvatarCache cache) {
  final state = backend.state();
  state.avatars = AvatarStore(state.api, state.storage, cache: cache);
  return state;
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  group('AvatarStore', () {
    test('downloads once per version and keeps only the newest', () async {
      final backend = FakeBackend();
      var served = photoV1;
      backend.on('GET /v1/me/avatar', (_) => jpeg(served));
      final cache = MemoryAvatarCache();
      final store = AvatarStore(
        backend.api()..token = 't',
        const FlutterSecureStorage(),
        cache: cache,
      );

      expect(await store.load('acc-1', 1), photoV1);
      expect(await store.load('acc-1', 1), photoV1);
      expect(
        backend.calls.where((c) => c == 'GET /v1/me/avatar'),
        hasLength(1),
      );
      expect(cache.files.keys, ['avatar-acc-1-1.jpg']);
      expect(backend.requests.first.headers['Authorization'], 'Bearer t');

      served = photoV2;
      expect(await store.load('acc-1', 2), photoV2);
      expect(cache.files.keys, ['avatar-acc-1-2.jpg']);

      expect(await store.load('acc-1', null), isNull);
      expect(cache.files, isEmpty);
    });

    test('uploads a multipart PUT and reports progress to 100%', () async {
      final backend = FakeBackend();
      late http.Request sent;
      backend.on('PUT /v1/me/avatar', (request) {
        sent = request;
        return uploaded(3);
      });
      final store = AvatarStore(
        backend.api()..token = 't',
        const FlutterSecureStorage(),
        cache: MemoryAvatarCache(),
      );
      final progress = <double>[];
      expect(await store.upload(photoV1, onProgress: progress.add), 3);
      expect(sent.headers['content-type'], startsWith('multipart/form-data'));
      expect(sent.headers['Authorization'], 'Bearer t');
      expect(latin1.decode(sent.bodyBytes), contains('name="file"'));
      expect(progress.first, 0);
      expect(progress.last, 1);
    });

    test('explains a refused photo in plain words', () async {
      final backend = FakeBackend()
        ..on(
          'PUT /v1/me/avatar',
          (_) => http.Response(
            '{"error":"image_too_small","detail":"short side"}',
            422,
          ),
        );
      final store = AvatarStore(
        backend.api(),
        const FlutterSecureStorage(),
        cache: MemoryAvatarCache(),
      );
      await expectLater(
        store.upload(photoV1),
        throwsA(
          isA<ApiException>()
              .having((e) => e.status, 'status', 422)
              .having((e) => e.message, 'message', contains('too small')),
        ),
      );
      expect(
        avatarErrorMessage({'error': 'unsupported_image'}),
        contains('JPEG or PNG'),
      );
      expect(avatarErrorMessage({'error': 'file_too_large'}), contains('5 MB'));
    });

    test('refuses a photo over 5 MB before sending it', () async {
      final backend = FakeBackend();
      final store = AvatarStore(
        backend.api(),
        const FlutterSecureStorage(),
        cache: MemoryAvatarCache(),
      );
      await expectLater(
        store.upload(Uint8List(maxAvatarBytes + 1)),
        throwsA(isA<ApiException>()),
      );
      expect(backend.requests, isEmpty);
    });

    test('the file cache writes, reads and deletes in a folder', () async {
      final folder = await Directory.systemTemp.createTemp('avatars');
      addTearDown(() => folder.delete(recursive: true));
      final cache = FileAvatarCache(() async => folder);
      await cache.write('avatar-a-1.jpg', photoV1);
      await File('${folder.path}/keep.txt').writeAsString('x');
      expect(await cache.read('avatar-a-1.jpg'), photoV1);
      expect(await cache.read('avatar-a-2.jpg'), isNull);
      await cache.deleteWhere((name) => name.startsWith('avatar-'));
      expect(await cache.read('avatar-a-1.jpg'), isNull);
      expect(File('${folder.path}/keep.txt').existsSync(), isTrue);
    });

    group('one-time move of the old phone-only photo', () {
      late Directory folder;
      late File old;
      setUp(() async {
        folder = await Directory.systemTemp.createTemp('legacy');
        old = File('${folder.path}/avatar-old.jpg')..writeAsBytesSync(photoV1);
        FlutterSecureStorage.setMockInitialValues({legacyAvatarKey: old.path});
      });
      tearDown(() => folder.delete(recursive: true));

      test('uploads it when the server has none, then deletes it', () async {
        final backend = FakeBackend()..json('PUT /v1/me/avatar', uploaded(1));
        const storage = FlutterSecureStorage();
        final store = AvatarStore(
          backend.api(),
          storage,
          cache: MemoryAvatarCache(),
        );
        expect(await store.migrateLegacy(null), 1);
        expect(backend.calls, ['PUT /v1/me/avatar']);
        expect(old.existsSync(), isFalse);
        expect(await storage.read(key: legacyAvatarKey), isNull);
        expect(await store.migrateLegacy(1), 1); // only once
        expect(backend.calls, hasLength(1));
      });

      test('keeps the server photo and drops the local one', () async {
        final backend = FakeBackend();
        const storage = FlutterSecureStorage();
        final store = AvatarStore(
          backend.api(),
          storage,
          cache: MemoryAvatarCache(),
        );
        expect(await store.migrateLegacy(4), 4);
        expect(backend.requests, isEmpty);
        expect(old.existsSync(), isFalse);
        expect(await storage.read(key: legacyAvatarKey), isNull);
      });

      test(
        'tries again later when the upload cannot reach the server',
        () async {
          final backend = FakeBackend()
            ..on('PUT /v1/me/avatar', (_) => http.Response('{}', 503));
          const storage = FlutterSecureStorage();
          final store = AvatarStore(
            backend.api(),
            storage,
            cache: MemoryAvatarCache(),
          );
          expect(await store.migrateLegacy(null), isNull);
          expect(old.existsSync(), isTrue);
          expect(await storage.read(key: legacyAvatarKey), old.path);
        },
      );

      test('sign-out clears cached photos and the old file', () async {
        final cache = MemoryAvatarCache()..files['avatar-a-1.jpg'] = photoV1;
        const storage = FlutterSecureStorage();
        final store = AvatarStore(FakeBackend().api(), storage, cache: cache);
        await store.clearCache();
        expect(cache.files, isEmpty);
        expect(old.existsSync(), isFalse);
        expect(await storage.read(key: legacyAvatarKey), isNull);
      });
    });
  });

  group('AppState', () {
    test(
      'reads avatar_version from /v1/me and forgets it on sign-out',
      () async {
        final backend = FakeBackend()
          ..json('GET /v1/me', {...me(), 'avatar_version': 5})
          ..json('POST /v1/auth/logout', null);
        final cache = MemoryAvatarCache()
          ..files['avatar-borrower-1-5.jpg'] = photoV1;
        final state = withMemoryCache(backend, cache);
        await state.refreshAccount();
        expect(state.avatarVersion, 5);
        expect(await state.loadAvatar(), photoV1);
        await state.signOut();
        expect(state.avatarVersion, isNull);
        expect(cache.files, isEmpty);
      },
    );

    test('an offline sign-out still clears the cached photo', () async {
      final backend = FakeBackend()
        ..json('GET /v1/me', {...me(), 'avatar_version': 3})
        ..on(
          'POST /v1/auth/logout',
          (_) => throw http.ClientException('offline'),
        );
      final cache = MemoryAvatarCache()
        ..files['avatar-borrower-1-3.jpg'] = photoV1;
      final state = withMemoryCache(backend, cache);
      await state.refreshAccount();
      await state.signOut();
      expect(state.signedIn, isFalse);
      expect(state.avatarVersion, isNull);
      expect(cache.files, isEmpty);
    });

    test('delete removes the photo on the server and the phone', () async {
      final backend = FakeBackend()
        ..json('GET /v1/me', {...me(), 'avatar_version': 2})
        ..on('DELETE /v1/me/avatar', (_) => http.Response('', 204));
      final cache = MemoryAvatarCache()
        ..files['avatar-borrower-1-2.jpg'] = photoV1;
      final state = withMemoryCache(backend, cache);
      await state.refreshAccount();
      await state.deleteAvatar();
      expect(state.avatarVersion, isNull);
      expect(cache.files, isEmpty);
      expect(backend.calls, contains('DELETE /v1/me/avatar'));
    });
  });

  group('ProfileScreen photo', () {
    void phone(WidgetTester tester) {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
    }

    // The small mint "+" button on the photo.
    final addPhoto = find.byIcon(LucideIcons400.plus);

    ImageProvider? shown(WidgetTester tester) => tester
        .widget<CircleAvatar>(find.byKey(const ValueKey('profile-avatar')))
        .backgroundImage;

    testWidgets('shows the photo stored on the server', (tester) async {
      phone(tester);
      final backend = FakeBackend()
        ..json('GET /v1/me', {...me(), 'avatar_version': 1})
        ..on('GET /v1/me/avatar', (_) => jpeg(tinyPng));
      final state = withMemoryCache(backend, MemoryAvatarCache());
      await state.refreshAccount();
      await tester.pumpWidget(
        routed(probeRouter(Scaffold(body: ProfileScreen(appState: state)))),
      );
      await settle(tester);
      expect(shown(tester), isA<MemoryImage>());
      expect(find.bySemanticsLabel('Change profile photo'), findsOneWidget);
    });

    testWidgets('fetches again when avatar_version changes', (tester) async {
      phone(tester);
      var served = tinyPng;
      final backend = FakeBackend()
        ..json('GET /v1/me', {...me(), 'avatar_version': 1})
        ..on('GET /v1/me/avatar', (_) => jpeg(served));
      final state = withMemoryCache(backend, MemoryAvatarCache());
      await state.refreshAccount();
      await tester.pumpWidget(
        routed(probeRouter(Scaffold(body: ProfileScreen(appState: state)))),
      );
      await settle(tester);
      served = Uint8List.fromList([...tinyPng]);
      backend.json('GET /v1/me', {...me(), 'avatar_version': 2});
      await state.refreshAccount();
      await settle(tester);
      expect(
        backend.calls.where((c) => c == 'GET /v1/me/avatar'),
        hasLength(2),
      );
    });

    testWidgets('uploads a picked photo and shows it', (tester) async {
      phone(tester);
      final backend = FakeBackend()
        ..json('GET /v1/me', me())
        ..json('PUT /v1/me/avatar', uploaded(1))
        ..on('GET /v1/me/avatar', (_) => jpeg(tinyPng));
      final state = withMemoryCache(backend, MemoryAvatarCache());
      await state.refreshAccount();
      await tester.pumpWidget(
        routed(
          probeRouter(
            Scaffold(
              body: ProfileScreen(
                appState: state,
                pickAvatar: () async => tinyPng,
              ),
            ),
          ),
        ),
      );
      await settle(tester);
      expect(shown(tester), isNull);
      await tester.tap(addPhoto);
      await settle(tester);
      expect(backend.calls, contains('PUT /v1/me/avatar'));
      expect(state.avatarVersion, 1);
      expect(shown(tester), isA<MemoryImage>());
      expect(find.textContaining('Uploading photo'), findsNothing);
    });

    testWidgets('says why a photo was refused', (tester) async {
      phone(tester);
      final backend = FakeBackend()
        ..json('GET /v1/me', me())
        ..on(
          'PUT /v1/me/avatar',
          (_) => http.Response('{"error":"unsupported_image"}', 415),
        );
      final state = withMemoryCache(backend, MemoryAvatarCache());
      await state.refreshAccount();
      await tester.pumpWidget(
        routed(
          probeRouter(
            Scaffold(
              body: ProfileScreen(
                appState: state,
                pickAvatar: () async => photoV1,
              ),
            ),
          ),
        ),
      );
      await settle(tester);
      await tester.tap(addPhoto);
      await settle(tester);
      expect(
        find.text('That file is not a photo we can use. Try a JPEG or PNG.'),
        findsOneWidget,
      );
      expect(state.avatarVersion, isNull);
    });
  });
}
