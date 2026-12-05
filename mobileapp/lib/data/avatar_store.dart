import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import 'credit_api.dart';

/// The preference key of the photo the app used to keep only on the phone.
const legacyAvatarKey = 'avatar_path';

/// The largest photo the server takes.
const maxAvatarBytes = 5 * 1024 * 1024;

/// Plain words for an avatar upload the server refused (ADR 0021 error codes).
String avatarErrorMessage(Object? body) {
  final data = body is Map ? body : const {};
  return switch (data['error']) {
    'image_too_small' =>
      'This photo is too small. Choose one at least 128 pixels wide.',
    'unsupported_image' =>
      'That file is not a photo we can use. Try a JPEG or PNG.',
    'file_too_large' => 'Choose a photo smaller than 5 MB.',
    _ =>
      data['detail'] is String
          ? data['detail'] as String
          : 'The photo could not be saved. Please try again.',
  };
}

/// Where downloaded profile photos are kept on the phone.
abstract class AvatarCache {
  Future<Uint8List?> read(String name);
  Future<void> write(String name, Uint8List bytes);

  /// Deletes every cached photo whose file name matches [test].
  Future<void> deleteWhere(bool Function(String name) test);
}

/// Files in the app support directory (not backed up to the gallery or shared storage).
class FileAvatarCache implements AvatarCache {
  final Future<Directory> Function() _directory;
  FileAvatarCache([Future<Directory> Function()? directory])
    : _directory = directory ?? getApplicationSupportDirectory;

  @override
  Future<Uint8List?> read(String name) async {
    final file = File('${(await _directory()).path}/$name');
    return await file.exists() ? file.readAsBytes() : null;
  }

  @override
  Future<void> write(String name, Uint8List bytes) async {
    final folder = await _directory();
    await folder.create(recursive: true);
    await File('${folder.path}/$name').writeAsBytes(bytes, flush: true);
  }

  @override
  Future<void> deleteWhere(bool Function(String name) test) async {
    final folder = await _directory();
    if (!await folder.exists()) return;
    await for (final entry in folder.list()) {
      final name = entry.uri.pathSegments.last;
      if (entry is File && test(name)) {
        try {
          await entry.delete();
        } catch (_) {}
      }
    }
  }
}

/// Keeps photos in memory; for tests.
class MemoryAvatarCache implements AvatarCache {
  final Map<String, Uint8List> files = {};

  @override
  Future<Uint8List?> read(String name) async => files[name];

  @override
  Future<void> write(String name, Uint8List bytes) async => files[name] = bytes;

  @override
  Future<void> deleteWhere(bool Function(String name) test) async =>
      files.removeWhere((name, _) => test(name));
}

bool _isAvatarFile(String name) =>
    name.startsWith('avatar-') && name.endsWith('.jpg');

/// The borrower's profile photo, stored on the server (ADR 0021) and cached per version
/// as `avatar-<accountId>-<version>.jpg`.
class AvatarStore {
  final CreditApi api;
  final FlutterSecureStorage storage;
  final AvatarCache cache;

  AvatarStore(this.api, this.storage, {AvatarCache? cache})
    : cache = cache ?? FileAvatarCache();

  static String fileName(String accountId, int version) =>
      'avatar-$accountId-$version.jpg';

  Map<String, String> get _auth => {
    if (api.token != null) 'Authorization': 'Bearer ${api.token}',
  };

  /// The photo for [version], from the cache or downloaded once; null when there is none.
  Future<Uint8List?> load(String accountId, int? version) async {
    if (accountId.isEmpty) return null;
    if (version == null) {
      await cache.deleteWhere(
        (name) => _isAvatarFile(name) && name.startsWith('avatar-$accountId-'),
      );
      return null;
    }
    final name = fileName(accountId, version);
    final cached = await cache.read(name);
    if (cached != null) return cached;
    final request = http.Request('GET', api.uri('/v1/me/avatar'))
      ..headers.addAll(_auth);
    final response = await api.client
        .send(request)
        .then(http.Response.fromStream)
        .timeout(const Duration(seconds: 20));
    if (response.statusCode == 404) return null;
    if (response.statusCode >= 400) {
      throw ApiException(
        'Your photo could not be loaded.',
        response.statusCode,
      );
    }
    final bytes = response.bodyBytes;
    // Older versions of this borrower's photo are no longer needed.
    await cache.deleteWhere(
      (name) =>
          _isAvatarFile(name) &&
          name.startsWith('avatar-$accountId-') &&
          name != fileName(accountId, version),
    );
    await cache.write(name, bytes);
    return bytes;
  }

  /// Sends [bytes] as the new photo; returns the server's new version.
  /// [onProgress] gets the share of bytes sent, from 0 to 1.
  Future<int> upload(
    Uint8List bytes, {
    void Function(double sent)? onProgress,
  }) async {
    if (bytes.length > maxAvatarBytes) {
      throw const ApiException('Choose a photo smaller than 5 MB.', 413);
    }
    final multipart = http.MultipartRequest('PUT', api.uri('/v1/me/avatar'))
      ..headers.addAll(_auth)
      ..files.add(
        http.MultipartFile.fromBytes('file', bytes, filename: 'avatar.jpg'),
      );
    final body = multipart.finalize();
    final total = multipart.contentLength;
    final request = http.StreamedRequest('PUT', multipart.url)
      ..headers.addAll(multipart.headers)
      ..contentLength = total;
    var sent = 0;
    onProgress?.call(0);
    unawaited(
      body
          .map((chunk) {
            sent += chunk.length;
            onProgress?.call(total == 0 ? 1 : sent / total);
            return chunk;
          })
          .pipe(request.sink),
    );
    final http.Response response;
    try {
      response = await api.client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60));
    } on TimeoutException {
      throw const ApiException('The upload timed out. Please try again.');
    } on http.ClientException {
      throw const ApiException(
        'Cannot reach the service. Check your connection and retry.',
      );
    }
    Object? data;
    try {
      data = response.body.isEmpty ? null : jsonDecode(response.body);
    } on FormatException {
      data = null;
    }
    if (response.statusCode >= 400) {
      throw ApiException(avatarErrorMessage(data), response.statusCode);
    }
    onProgress?.call(1);
    return (data as Map)['version'] as int;
  }

  /// Removes the photo from the server and this phone.
  Future<void> remove(String accountId) async {
    await api.request('DELETE', '/v1/me/avatar');
    await load(accountId, null);
  }

  /// Once: a photo kept only on this phone by older app versions is uploaded when the server
  /// has none, then deleted. Returns the version the server now has.
  Future<int?> migrateLegacy(int? serverVersion) async {
    final path = await storage.read(key: legacyAvatarKey);
    if (path == null) return serverVersion;
    var version = serverVersion;
    final file = File(path);
    if (version == null && await file.exists()) {
      try {
        version = await upload(await file.readAsBytes());
      } on ApiException catch (error) {
        // No connection: try again next time. A refused photo is dropped.
        if (error.status == null || error.status! >= 500) return serverVersion;
      }
    }
    await storage.delete(key: legacyAvatarKey);
    try {
      if (await file.exists()) await file.delete();
    } catch (_) {}
    return version;
  }

  /// On sign-out: the next person on this phone starts without anyone's photo.
  Future<void> clearCache() async {
    try {
      await cache.deleteWhere(_isAvatarFile);
    } catch (_) {
      // Sign-out must finish even when the cache folder cannot be reached.
    }
    final legacy = await storage.read(key: legacyAvatarKey);
    await storage.delete(key: legacyAvatarKey);
    if (legacy != null) {
      try {
        await File(legacy).delete();
      } catch (_) {}
    }
  }
}
