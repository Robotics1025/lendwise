import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

class ApiException implements Exception {
  final String message;
  final int? status;
  const ApiException(this.message, [this.status]);
  @override
  String toString() => message;
}

/// Shorter than a server's keep-alive, so a connection it has closed is never reused.
const _idleTimeout = Duration(seconds: 3);

class CreditApi {
  final http.Client client;
  final String baseUrl;
  String? token;
  final Map<String, String> _keys = {};
  Future<String?> Function(String)? loadPendingKey;
  Future<void> Function(String, String?)? savePendingKey;

  CreditApi({http.Client? client, String? baseUrl})
    : client = client ?? IOClient(HttpClient()..idleTimeout = _idleTimeout),
      baseUrl = baseUrl ?? const String.fromEnvironment('API_BASE_URL');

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
    final fingerprint = '$baseUrl:$token:$method:$path:$encoded';
    if (idempotent) {
      final saved = await loadPendingKey?.call(fingerprint);
      _keys[fingerprint] =
          saved ??
          _keys[fingerprint] ??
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
          .timeout(const Duration(seconds: 20));
      dynamic data;
      try {
        data = response.body.isEmpty ? null : jsonDecode(response.body);
      } on FormatException {
        throw const ApiException(
          'The service returned an unexpected response. Please retry.',
        );
      }
      if (response.statusCode >= 400) {
        final detail = data is Map ? data['detail'] : null;
        throw ApiException(
          detail is String
              ? detail
              : 'Request could not be completed (${response.statusCode}). Check your information and retry.',
          response.statusCode,
        );
      }
      if (idempotent) {
        await savePendingKey?.call(fingerprint, null);
        _keys.remove(fingerprint);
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
