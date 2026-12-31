import 'dart:async';
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../flow/auth_flow.dart';
import 'package:http/http.dart' as http;

import 'api_errors.dart';
import 'biometric.dart';
import 'credit_api.dart';
import 'phone_auth.dart';
import 'push_messaging.dart';

/// True when offline demo mode is explicitly requested (--dart-define=DEMO_MODE=true).
const demoMode = bool.fromEnvironment('DEMO_MODE');

/// True when this build connects to the LendWise API (default on; opt out with DEMO_MODE=true).
const backendConfigured = !demoMode && configuredApiBaseUrl != '';

/// The backend in use, when the build is connected to the API.
Backend? activeBackend;

/// The LendWise API session on this phone: token and the PIN check used to unlock.
class Backend {
  Backend({CreditApi? api, FlutterSecureStorage? store, PhoneAuthentication? phone})
      : this._(api ?? CreditApi(), store, phone);

  Backend._(CreditApi api, FlutterSecureStorage? store, PhoneAuthentication? phone)
      : api = api,
        _store = store ?? const FlutterSecureStorage(),
        phone = phone ?? defaultPhoneAuthentication(api);

  final CreditApi api;
  final FlutterSecureStorage _store;
  final PhoneAuthentication phone;

  /// The borrower as `GET /v1/me` returned them.
  Map<String, dynamic>? me;

  static const _tokenKey = 'lw.session';
  static const _pinKey = 'lw.pin';
  static const _phoneKey = 'lw.phone';

  bool get signedIn => api.token != null;

  /// Loads a saved token from secure storage with no network call so the
  /// splash screen can open the PIN / biometric screen right away.
  Future<bool> loadSavedSession() async {
    final token = await _read(_tokenKey);
    if (token == null) return false;
    api.token = token;
    _phone = await _read(_phoneKey);
    return true;
  }

  /// Restores a saved session; true when it is still valid.
  Future<bool> restore() async {
    final token = await _read(_tokenKey);
    if (token == null) return false;
    api.token = token;
    try {
      await refreshMe();
      return true;
    } on ApiException catch (e) {
      if (e.status == 401 || e.status == 403) {
        await clear();
        return false;
      }
      // Offline: keep the session; screens retry.
      return true;
    }
  }

  Future<Map<String, dynamic>> refreshMe() async {
    me = (await api.request('GET', '/v1/me')) as Map<String, dynamic>;
    api.account = me?['id'] as String?;
    return me!;
  }

  String? get savedPhone => _phone;
  String? _phone;

  Future<void> _saveSession(Map<String, dynamic> session, String phone, String pin) async {
    api.token = session['token'] as String;
    me = session['me'] as Map<String, dynamic>?;
    api.account = me?['id'] as String?;
    _phone = phone;
    await _store.write(key: _tokenKey, value: api.token);
    await _store.write(key: _pinKey, value: _hash(phone, pin));
    await _store.write(key: _phoneKey, value: phone);
  }

  /// Checks [pin] against the one saved at sign-in, for unlocking the app.
  Future<bool> checkPin(String pin) async {
    final saved = await _read(_pinKey);
    final phone = await _read(_phoneKey) ?? '';
    return saved != null && saved == _hash(phone, pin);
  }

  Future<void> rememberPin(String pin) async {
    final phone = await _read(_phoneKey) ?? '';
    await _store.write(key: _pinKey, value: _hash(phone, pin));
  }

  /// Server push (FCM). Set by main.
  PushMessaging push = const NoPushMessaging();
  String? _pushToken;

  /// Tells the API where to send pushes; quiet when there is no permission or token.
  Future<void> registerDevice([String? token]) async {
    if (!signedIn) return;
    try {
      if (token == null && !await push.permitted) return;
      final value = token ?? await push.token();
      if (value == null || value == _pushToken) return;
      await api.request('POST', '/v1/me/devices', body: {'token': value, 'platform': 'android'});
      _pushToken = value;
    } catch (_) {}
  }

  /// Uploads a new profile photo (PUT /v1/me/avatar) and refreshes the account.
  Future<void> uploadAvatar(String path) async {
    final req = http.MultipartRequest('PUT', api.uri('/v1/me/avatar'))
      ..headers['Authorization'] = 'Bearer ${api.token}'
      ..headers['Accept'] = 'application/json'
      ..files.add(await http.MultipartFile.fromPath('file', path));
    final res = await http.Response.fromStream(
      await api.client.send(req).timeout(const Duration(seconds: 60)),
    );
    if (res.statusCode >= 400) {
      dynamic data;
      try {
        data = jsonDecode(res.body);
      } catch (_) {}
      throw ApiException(apiErrorMessage(res.statusCode, data), res.statusCode);
    }
  }

  Future<bool> unlockWithFingerprint() => confirmBiometric('Unlock LendWise');

  static const _fingerKey = 'lw.finger';
  static String _seenLevelKey(String phone) => 'lw_seen_level_$phone';

  /// Last borrowing level seen/celebrated on this phone for [phone], or null if never seeded.
  Future<int?> seenLevel(String phone) async {
    if (phone.isEmpty) return null;
    final raw = await _read(_seenLevelKey(phone));
    return raw == null ? null : int.tryParse(raw);
  }

  /// Stores the last borrowing level seen/celebrated on this phone for [phone].
  Future<void> saveSeenLevel(String phone, int level) async {
    if (phone.isEmpty) return;
    try {
      await _store.write(key: _seenLevelKey(phone), value: '$level');
    } catch (_) {}
  }

  /// Whether the borrower turned on fingerprint unlock on this phone.
  Future<bool> fingerprintOn() async => await _read(_fingerKey) == '1';

  Future<void> setFingerprintOn(bool on) async {
    try {
      await _store.write(key: _fingerKey, value: on ? '1' : '0');
    } catch (_) {}
  }

  Future<void> signOut() async {
    try {
      final t = _pushToken;
      _pushToken = null;
      if (signedIn && t != null) {
        await api.request('DELETE', '/v1/me/devices/${Uri.encodeComponent(t)}');
      }
    } catch (_) {}
    try {
      if (signedIn) await api.request('POST', '/v1/auth/logout');
    } catch (_) {}
    await clear();
  }

  Future<void> clear() async {
    api.token = null;
    api.account = null;
    me = null;
    api.forgetPendingKeys();
    for (final k in [_tokenKey, _pinKey, _phoneKey, _fingerKey]) {
      try {
        await _store.delete(key: k);
      } catch (_) {}
    }
  }

  Future<String?> _read(String key) async {
    try {
      return await _store.read(key: key);
    } catch (_) {
      return null;
    }
  }

  static String _hash(String phone, String pin) =>
      sha256.convert(utf8.encode('lendwise|$phone|$pin')).toString();
}

/// Sign-up and log-in against the API: SMS proof from Firebase, then the PIN.
class ApiAuthGateway implements AuthGateway {
  ApiAuthGateway(this.backend);

  final Backend backend;
  String? _verificationId;
  String? _idToken;
  bool? _pinSet;

  @override
  Future<bool> accountExists(String phone) async => false;

  @override
  Future<bool> hasPin() async => _pinSet ?? false;

  @override
  Future<void> sendCode(String phone) {
    final done = Completer<void>();
    _verificationId = null;
    _idToken = null;
    backend.phone.send(
      number: phone,
      codeSent: (id) {
        _verificationId = id;
        if (!done.isCompleted) done.complete();
      },
      completed: (token) {
        // Android read the SMS itself.
        _idToken = token;
        if (!done.isCompleted) done.complete();
      },
      failed: (e) {
        if (!done.isCompleted) done.completeError(e);
      },
    );
    return done.future.timeout(
      const Duration(seconds: 40),
      onTimeout: () => throw const PhoneSendError(
        'We could not reach the network to send your code. Check your internet connection and try again.',
      ),
    );
  }

  @override
  Future<bool> verifyCode(String phone, String code) async {
    if (_idToken == null) {
      final id = _verificationId;
      if (id == null) return false;
      try {
        _idToken = await backend.phone.confirm(id, code);
      } catch (_) {
        return false;
      }
    }
    final status = await backend.api.request(
      'POST',
      '/v1/auth/phone/status',
      body: {'id_token': _idToken},
    ) as Map<String, dynamic>;
    _pinSet = status['pin_set'] == true;
    return true;
  }

  @override
  Future<void> createAccount({
    required String phone,
    required String pin,
    String? referralCode,
    required bool marketingConsent,
  }) async {
    final session = await backend.api.request(
      'POST',
      '/v1/auth/phone',
      body: {
        'id_token': _idToken,
        'pin': pin,
        if (referralCode != null && referralCode.isNotEmpty) 'referral_code': referralCode,
        'marketing_opt_in': marketingConsent,
      },
    ) as Map<String, dynamic>;
    await backend._saveSession(session, phone, pin);
    _idToken = null;
  }

  @override
  Future<bool> logIn({required String phone, required String pin}) async {
    if (_idToken == null) {
      // Unlocking a saved session on this phone.
      return backend.checkPin(pin);
    }
    try {
      final session = await backend.api.request(
        'POST',
        '/v1/auth/phone',
        body: {'id_token': _idToken, 'pin': pin},
      ) as Map<String, dynamic>;
      await backend._saveSession(session, phone, pin);
      _idToken = null;
      return true;
    } on ApiException catch (e) {
      if (e.code == 'invalid_pin') return false;
      rethrow;
    }
  }

  @override
  Future<bool> changePin(String current, String next) async {
    try {
      await backend.api.request(
        'POST',
        '/v1/me/pin',
        idempotent: true,
        body: {'current_pin': current, 'new_pin': next},
      );
      await backend.rememberPin(next);
      return true;
    } on ApiException catch (e) {
      if (e.code == 'invalid_pin') return false;
      rethrow;
    }
  }
}
