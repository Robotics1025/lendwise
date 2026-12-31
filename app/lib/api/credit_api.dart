import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

import 'api_errors.dart';

class ApiException implements Exception {
  final String message;
  final int? status;

  /// The API's machine-readable `error`, such as `assistant_rate_limited`, when it sent one.
  final String? code;

  /// Per-field messages from a validation error, keyed by the API's dotted path
  /// (`profile.address`), so a screen can show each under its own field.
  final Map<String, String> fields;
  const ApiException(
    this.message, [
    this.status,
    this.code,
    this.fields = const {},
  ]);
  @override
  String toString() => message;
}

/// Default production LendWise API address (override with --dart-define=API_BASE_URL=...).
const defaultApiBaseUrl = 'https://api.lendwise.goodisonparkservices.com';

const configuredApiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: defaultApiBaseUrl,
);

class CreditApi {
  final http.Client client;
  final String baseUrl;
  String? token;

  /// The signed-in account's id. Pending idempotency keys are filed under it, never the token.
  String? account;
  final Map<String, String> _keys = {};
  Future<String?> Function(String)? loadPendingKey;
  Future<void> Function(String, String?)? savePendingKey;

  /// Where a command's idempotency key is filed: the account and a hash of the request,
  /// so neither the session token nor what was sent is stored in plain text.
  String pendingName(String method, String path, String? body) =>
      '${account ?? 'anonymous'}:'
      '${sha256.convert(utf8.encode('$method|$path|${body ?? ''}'))}';

  /// Drops keys held in memory, for sign-out.
  void forgetPendingKeys() => _keys.clear();

  CreditApi({http.Client? client, String? baseUrl})
    : client = client ?? http.Client(),
      baseUrl = baseUrl ?? configuredApiBaseUrl;

  Uri uri(String path) {
    final base = Uri.tryParse(baseUrl);
    if (base == null ||
        !base.hasAuthority ||
        !['http', 'https'].contains(base.scheme)) {
      throw const ApiException(
        'Set API_BASE_URL to your lending API address before connecting.',
      );
    }
    return Uri.parse('${baseUrl.replaceAll(RegExp(r'/+$'), '')}$path');
  }

  Future<dynamic> request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool idempotent = false,
  }) async {
    final encoded = body == null ? null : jsonEncode(body);
    final fingerprint = pendingName(method, path, encoded);
    if (idempotent) {
      final saved = await loadPendingKey?.call(fingerprint);
      _keys[fingerprint] =
          saved ??
          // With a store, an expired key is gone from it and must not come back from memory.
          (loadPendingKey == null ? _keys[fingerprint] : null) ??
          List.generate(
            24,
            (_) =>
                Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
          ).join();
      await savePendingKey?.call(fingerprint, _keys[fingerprint]);
    }
    final headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
      if (idempotent) 'Idempotency-Key': _keys[fingerprint]!,
    };
    try {
      final request = http.Request(method, uri(path))..headers.addAll(headers);
      if (encoded != null) request.body = encoded;
      final response = await client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 30));
      // Any answer short of a server error settles the command; a retry is then a new one.
      if (idempotent && response.statusCode < 500) {
        await savePendingKey?.call(fingerprint, null);
        _keys.remove(fingerprint);
      }
      dynamic data;
      try {
        data = response.body.isEmpty ? null : jsonDecode(response.body);
      } on FormatException {
        throw const ApiException(
          'The service returned an unexpected response. Please retry.',
        );
      }
      if (response.statusCode >= 400) {
        throw ApiException(
          apiErrorMessage(response.statusCode, data),
          response.statusCode,
          data is Map && data['error'] is String
              ? data['error'] as String
              : null,
          apiFieldErrors(data),
        );
      }
      return data;
    } on TimeoutException {
      throw const ApiException(
        'The service timed out. Retry to check the same request safely.',
      );
    } on http.ClientException {
      throw const ApiException(
        'Cannot reach the service. Check your connection and retry.',
      );
    }
  }

  void close() => client.close();
}
