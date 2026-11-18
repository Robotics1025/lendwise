import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../data/avatar_store.dart';
import '../data/biometric.dart';
import '../data/models/user_model.dart';
import '../data/credit_api.dart';
import '../data/push_messaging.dart';
import 'notifications_state.dart';

/// A pending idempotency key older than this is dropped; the command is treated as new.
const pendingKeyLifetime = Duration(hours: 24);

const _noUser = UserModel(
  id: '',
  fullName: '',
  email: '',
  phoneNumber: '',
  kycStatus: KycStatus.notStarted,
  creditLimit: 0,
);

class AppState extends ChangeNotifier {
  /// Back from the background after this long, a biometric borrower confirms again.
  static const relockAfter = Duration(minutes: 5);

  final CreditApi api;
  final FlutterSecureStorage storage;
  final PushMessaging push;
  late final NotificationsState notifications = NotificationsState(api);
  String? borrowingLimit;

  /// The whole `BorrowingLimit` from the last dashboard refresh: level, ladder, next step.
  Map<String, dynamic>? limitDetails;
  bool marketingOptIn = false;
  bool _marketingChanged = false;

  /// The marketing box on the sign-up screen was ticked or unticked.
  void toggleMarketingOptIn() {
    marketingOptIn = !marketingOptIn;
    _marketingChanged = true;
  }

  /// What onboarding should record: a choice made in this flow, otherwise what the server
  /// already holds (in-memory [marketingOptIn] is false again after an app restart).
  bool get onboardingMarketingConsent =>
      _marketingChanged ? marketingOptIn : marketingSubscribed;
  String referralCode = '';
  bool marketingSubscribed = false;
  bool creditProfileCompleted = false;
  String _signedInPhone = '';
  String get phoneNumber => _signedInPhone;
  String? dashboardError;
  List<Map<String, dynamic>> applications = [];
  List<Map<String, dynamic>> loans = [];

  /// The loan being paid out or repaid, if any (newest first from the API).
  Map<String, dynamic>? get currentLoan {
    for (final loan in loans) {
      final status = loan['status'];
      if (status == 'active' ||
          status == 'awaiting_payout' ||
          status == 'payout_failed') {
        return loan;
      }
    }
    return null;
  }

  Future<void> refreshLoans() async {
    try {
      loans = ((await api.request('GET', '/v1/me/loans')) as List)
          .cast<Map<String, dynamic>>();
    } on ApiException catch (error) {
      if (error.status != 404) rethrow;
      loans = [];
    }
    notifyListeners();
  }

  /// Fetches one loan and keeps the list in step with it.
  Future<Map<String, dynamic>> loadLoan(String id) async {
    final loan =
        (await api.request('GET', '/v1/me/loans/$id')) as Map<String, dynamic>;
    final index = loans.indexWhere((item) => item['id'] == id);
    loans = index < 0 ? [loan, ...loans] : ([...loans]..[index] = loan);
    notifyListeners();
    return loan;
  }

  Future<Map<String, dynamic>> fetchBorrowingLimit() async {
    final limit = (await api.request(
      'GET',
      '/v1/me/borrowing-limit',
    )) as Map<String, dynamic>;
    limitDetails = limit;
    borrowingLimit = limit['limit'] as String?;
    notifyListeners();
    return limit;
  }

  /// Notification choices, or null while the API does not offer them yet.
  Future<Map<String, dynamic>?> notificationPreferences() async {
    try {
      return (await api.request('GET', '/v1/me/notification-preferences'))
          as Map<String, dynamic>;
    } on ApiException catch (error) {
      if (error.status == 404) return null;
      rethrow;
    }
  }

  Future<Map<String, dynamic>> saveNotificationPreferences(
    Map<String, bool> preferences,
  ) async => (await api.request(
    'PUT',
    '/v1/me/notification-preferences',
    body: preferences,
  )) as Map<String, dynamic>;

  /// Asks for a copy, correction or deletion of the borrower's data.
  Future<Map<String, dynamic>> requestData(
    String kind, {
    String? details,
  }) async => (await api.request(
    'POST',
    '/v1/me/data-requests',
    body: {'kind': kind, 'details': ?details},
    idempotent: true,
  )) as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> dataRequests() async {
    try {
      final data = await api.request('GET', '/v1/me/data-requests');
      final list = data is Map ? data['items'] : data;
      return (list as List).cast<Map<String, dynamic>>();
    } on ApiException catch (error) {
      if (error.status == 404) return [];
      rethrow;
    }
  }

  String? _pushToken;

  /// Tells the API where to send pushes. Quietly does nothing without permission or token.
  Future<void> registerDevice([String? token]) async {
    if (!signedIn) return;
    try {
      if (token == null && !await push.permitted) return;
      final value = token ?? await push.token();
      if (value == null || value == _pushToken) return;
      await api.request(
        'POST',
        '/v1/me/devices',
        body: {'token': value, 'platform': 'android'},
      );
      _pushToken = value;
    } catch (error) {
      debugPrint('Device not registered for push: $error');
    }
  }

  Future<void> _unregisterDevice() async {
    final token = _pushToken ?? await push.token().catchError((_) => null);
    _pushToken = null;
    if (token == null) return;
    try {
      await api.request(
        'DELETE',
        '/v1/me/devices/${Uri.encodeComponent(token)}',
      );
    } catch (error) {
      debugPrint('Device not removed from push: $error');
    }
  }

  /// Whether the push explainer has been shown, so it is asked only once.
  Future<bool> get pushPrompted async =>
      await storage.read(key: 'push_prompted') != null;

  Future<void> markPushPrompted() =>
      storage.write(key: 'push_prompted', value: 'true');

  /// Ask Mobile Money to collect [amount]; the borrower approves it on their phone.
  /// [payFrom] is the number to collect from; the loan's own number when null.
  Future<Map<String, dynamic>> repay(
    String loanId,
    String amount, {
    String? payFrom,
    String? method,
  }) async {
    final loan = await api.request(
      'POST',
      '/v1/me/loans/$loanId/repayments',
      body: {'amount': amount, 'pay_from': ?payFrom, 'method': ?method},
      idempotent: true,
    );
    await refreshLoans();
    await refreshDashboard();
    return loan as Map<String, dynamic>;
  }

  String? nextApplicationsCursor;

  /// The Help assistant conversation of this session, so reopening Help continues it.
  String? assistantConversation;
  bool _refreshingDashboard = false;
  bool onboardingCompleted = false;
  bool get signedIn => api.token != null;
  Future<void> refreshAccount() async {
    final me = await api.request('GET', '/v1/me');
    _session({'token': api.token, 'me': me});
  }

  AppState({
    CreditApi? api,
    FlutterSecureStorage? storage,
    this.push = const NoPushMessaging(),
  }) : api = api ?? CreditApi(),
       storage = storage ?? const FlutterSecureStorage() {
    this.api.loadPendingKey = (name) async =>
        (await _pendingCommands())[name]?['key'] as String?;
    this.api.savePendingKey = (name, value) async {
      final entries = await _pendingCommands();
      if (value == null) {
        entries.remove(name);
      } else {
        final kept = entries[name];
        entries[name] = {
          'key': value,
          // A retry keeps the first attempt's time, so the key still expires a day after it.
          'at': kept?['key'] == value
              ? kept!['at']
              : clock().millisecondsSinceEpoch,
        };
      }
      if (entries.isEmpty) {
        await this.storage.delete(key: _pendingKey);
      } else {
        await this.storage.write(key: _pendingKey, value: jsonEncode(entries));
      }
    };
  }

  static const _pendingKey = 'credit_pending_commands';

  /// Replaced in tests to move time on.
  DateTime Function() clock = DateTime.now;

  /// Unexpired pending commands, by account and request hash. Anything older, unreadable or
  /// in the old token-bearing format is left out (and so dropped on the next save).
  Future<Map<String, Map<String, dynamic>>> _pendingCommands() async {
    final raw = await storage.read(key: _pendingKey);
    if (raw == null) return {};
    Object? decoded;
    try {
      decoded = jsonDecode(raw);
    } on FormatException {
      return {};
    }
    if (decoded is! Map) return {};
    final now = clock().millisecondsSinceEpoch;
    return {
      for (final MapEntry(:key, :value) in decoded.entries)
        if (key is String &&
            value is Map &&
            value['key'] is String &&
            value['at'] is int &&
            now - (value['at'] as int) < pendingKeyLifetime.inMilliseconds)
          key: value.cast<String, dynamic>(),
    };
  }

  // ---- Biometric lock ----

  final _locked = ValueNotifier<bool>(false);
  bool _biometricOn = false;
  DateTime? _backgroundedAt;

  /// Fires when the lock closes or opens, so the router can re-check where it is.
  Listenable get lockChanges => _locked;

  /// True when biometric login is off, or after the borrower confirmed it's them.
  bool get unlocked => !_locked.value;

  /// Asks the phone for a face or fingerprint match; replaced in tests.
  Future<bool> Function(String reason) confirmIdentity = confirmBiometric;

  /// A push or deep link that arrived while locked (or before the session was restored).
  String? pendingRoute;

  void lock() => _locked.value = true;
  void unlock() => _locked.value = false;

  /// Opens [route] now if the borrower may see it, otherwise keeps it for after the unlock.
  void openRoute(String route, void Function(String route) open) {
    if (signedIn && unlocked) {
      open(route);
    } else {
      pendingRoute = route;
    }
  }

  String? takePendingRoute() {
    final route = pendingRoute;
    pendingRoute = null;
    return route;
  }

  void appPaused(DateTime now) => _backgroundedAt ??= now;

  void appResumed(DateTime now) {
    final since = _backgroundedAt;
    _backgroundedAt = null;
    if (since != null &&
        signedIn &&
        _biometricOn &&
        now.difference(since) >= relockAfter) {
      lock();
    }
  }

  Future<void> restoreSession() async {
    // Already restored: the lock screen came back after time in the background.
    if (signedIn && _currentUser.id.isNotEmpty) return;
    final token = await storage.read(key: 'credit_session');
    if (token == null) return;
    // Lock before the token is in place, so nothing protected opens in between.
    _biometricOn = await biometricEnabled;
    if (_biometricOn) lock();
    api.token = token;
    try {
      await refreshAccount();
      unawaited(registerDevice());
    } on ApiException catch (error) {
      if (error.status != 401 && error.status != 403) rethrow;
      await _clearLocal();
    }
  }

  Future<void> refreshDashboard() async {
    if (_refreshingDashboard) return;
    _refreshingDashboard = true;
    dashboardError = null;
    try {
      final limit = await api.request('GET', '/v1/me/borrowing-limit');
      limitDetails = (limit as Map).cast<String, dynamic>();
      borrowingLimit = limit['limit'] as String;
      final page = await api.request('GET', '/v1/me/loan-applications');
      applications = (page['items'] as List).cast<Map<String, dynamic>>();
      nextApplicationsCursor = page['next_cursor'] as String?;
      loans = ((await api.request('GET', '/v1/me/loans')) as List)
          .cast<Map<String, dynamic>>();
    } catch (error) {
      dashboardError = '$error';
    } finally {
      _refreshingDashboard = false;
    }
    notifyListeners();
  }

  Future<void> loadMoreApplications() async {
    final cursor = nextApplicationsCursor;
    if (cursor == null || _refreshingDashboard) return;
    _refreshingDashboard = true;
    try {
      final page = await api.request(
        'GET',
        '/v1/me/loan-applications?cursor=${Uri.encodeQueryComponent(cursor)}',
      );
      applications = [
        ...applications,
        ...(page['items'] as List).cast<Map<String, dynamic>>(),
      ];
      nextApplicationsCursor = page['next_cursor'] as String?;
      dashboardError = null;
    } catch (error) {
      dashboardError = '$error';
    } finally {
      _refreshingDashboard = false;
    }
    notifyListeners();
  }

  Future<void> _storeSession(Object? session) async {
    _session(session as Map<String, dynamic>);
    // Signing in with the phone number and PIN is the confirmation.
    unlock();
    _biometricOn = await biometricEnabled;
    await storage.write(key: 'credit_session', value: api.token);
    unawaited(registerDevice());
  }

  Future<bool> phonePinSet(String idToken) async {
    final status = await api.request(
      'POST',
      '/v1/auth/phone/status',
      body: {'id_token': idToken},
    );
    return status['pin_set'] as bool;
  }

  Future<void> signInWithPhone(String idToken, String pin) async =>
      _storeSession(
        await api.request(
          'POST',
          '/v1/auth/phone',
          body: {
            'id_token': idToken,
            'pin': pin,
            if (referralCode.isNotEmpty) 'referral_code': referralCode,
            if (marketingOptIn) 'marketing_opt_in': true,
          },
        ),
      );

  Future<void> resetPin(String idToken, String pin, String nationalId) async =>
      _storeSession(
        await api.request(
          'POST',
          '/v1/auth/phone/reset-pin',
          body: {
            'id_token': idToken,
            'pin': pin,
            if (nationalId.trim().isNotEmpty) 'national_id': nationalId.trim(),
          },
        ),
      );

  Future<void> setMarketing(bool subscribed) async {
    final me = await api.request(
      'POST',
      '/v1/me/marketing',
      body: {'subscribed': subscribed},
    );
    marketingSubscribed = me['marketing_opt_in'] == true;
    creditProfileCompleted = me['credit_profile_completed'] == true;
    notifyListeners();
  }

  String get _firstOfferKey => 'first_offer_seen:${_currentUser.id}';

  /// Per account: someone else signing in on this phone still sees their first offer.
  Future<bool> get firstOfferSeen async =>
      await storage.read(key: _firstOfferKey) != null;

  Future<void> markFirstOfferSeen() =>
      storage.write(key: _firstOfferKey, value: 'true');

  String get _scamTipsKey => 'scam_tips_seen:${_currentUser.id}';

  /// Per account: the scam-safety tips show once, before the first loan request.
  Future<bool> get scamTipsSeen async =>
      await storage.read(key: _scamTipsKey) != null;

  Future<void> markScamTipsSeen() =>
      storage.write(key: _scamTipsKey, value: 'true');

  Future<bool> get biometricEnabled async =>
      await storage.read(key: 'biometric_enabled') == 'true';

  Future<void> setBiometricEnabled(bool enabled) async {
    _biometricOn = enabled;
    await storage.write(key: 'biometric_enabled', value: '$enabled');
  }

  /// The profile photo, kept on the server (ADR 0021). Tests swap in a memory cache.
  late AvatarStore avatars = AvatarStore(api, storage);

  /// `Me.avatar_version`: null while the borrower has no photo.
  int? avatarVersion;

  /// The borrower's photo bytes, downloaded when its version changed; null when none.
  Future<Uint8List?> loadAvatar() async {
    final migrated = await avatars.migrateLegacy(avatarVersion);
    if (migrated != avatarVersion) {
      avatarVersion = migrated;
      notifyListeners();
    }
    return avatars.load(currentUser.id, avatarVersion);
  }

  /// Uploads a new photo; [onProgress] gets the share sent (0 to 1).
  Future<Uint8List?> uploadAvatar(
    Uint8List bytes, {
    void Function(double sent)? onProgress,
  }) async {
    avatarVersion = await avatars.upload(bytes, onProgress: onProgress);
    notifyListeners();
    return avatars.load(currentUser.id, avatarVersion);
  }

  Future<void> deleteAvatar() async {
    await avatars.remove(currentUser.id);
    avatarVersion = null;
    notifyListeners();
  }

  Future<void> changePin(String currentPin, String newPin) => api.request(
    'POST',
    '/v1/me/pin',
    body: {'current_pin': currentPin, 'new_pin': newPin},
  );

  Future<bool> get welcomeSeen async =>
      await storage.read(key: 'welcome_seen') != null;

  Future<void> markWelcomeSeen() =>
      storage.write(key: 'welcome_seen', value: 'true');

  void _session(Map<String, dynamic> session) {
    final me = session['me'] as Map<String, dynamic>;
    if (!(me['roles'] as List).contains('borrower')) {
      api.token = null;
      throw const ApiException(
        'Use a borrower account to sign in to LendWise.',
        403,
      );
    }
    api.token = session['token'] as String;
    api.account = me['id'] as String;
    _signedInPhone = me['phone_number'] as String? ?? '';
    marketingSubscribed = me['marketing_opt_in'] == true;
    creditProfileCompleted = me['credit_profile_completed'] == true;
    avatarVersion = me['avatar_version'] as int?;
    onboardingCompleted =
        me['onboarding_completed'] == true && me['profile'] != null;
    _currentUser = UserModel(
      id: me['id'] as String,
      fullName: me['display_name'] as String? ?? 'Welcome',
      email: me['email'] as String? ?? '',
      phoneNumber: me['mobile_money_number'] as String? ?? '',
      creditLimit: 0,
      kycStatus: switch (me['identity_status']) {
        'verified' => KycStatus.verified,
        'pending' => KycStatus.pending,
        'rejected' => KycStatus.actionRequired,
        _ => KycStatus.notStarted,
      },
    );
    notifyListeners();
  }

  /// Signs out on this phone whatever the network says. Telling the server (logout, push
  /// device removal) is best effort: offline, timed out or an already-expired session (401)
  /// must not leave the session or the borrower's data behind.
  Future<void> signOut() async {
    if (api.token != null) {
      try {
        await Future.wait([
          _unregisterDevice(),
          api.request('POST', '/v1/auth/logout'),
        ]).timeout(const Duration(seconds: 8));
      } catch (error) {
        debugPrint('Server sign-out skipped: $error');
      }
    }
    await _clearLocal();
  }

  /// Forgets the session and everything belonging to the borrower, in memory and on disk.
  /// Keeps only phone-level choices (intro slides seen, push explainer shown).
  Future<void> _clearLocal() async {
    api
      ..token = null
      ..account = null
      ..forgetPendingKeys();
    _locked.value = false;
    _biometricOn = false;
    _backgroundedAt = null;
    pendingRoute = null;
    assistantConversation = null;
    _pushToken = null;
    _currentUser = _noUser;
    _signedInPhone = '';
    onboardingCompleted = false;
    creditProfileCompleted = false;
    marketingOptIn = false;
    _marketingChanged = false;
    marketingSubscribed = false;
    referralCode = '';
    nextApplicationsCursor = null;
    dashboardError = null;
    avatarVersion = null;
    borrowingLimit = null;
    limitDetails = null;
    applications = [];
    loans = [];
    notifications.clear();
    String? avatar;
    try {
      avatar = await storage.read(key: 'avatar_path');
    } catch (_) {}
    for (final key in [
      'credit_session',
      _pendingKey,
      'avatar_path',
      'biometric_enabled',
    ]) {
      try {
        await storage.delete(key: key);
      } catch (error) {
        debugPrint('Could not remove $key: $error');
      }
    }
    // The photo belongs to this borrower; the next person on this phone starts without it.
    try {
      await avatars.clearCache();
    } catch (error) {
      debugPrint('Could not clear the photo cache: $error');
    }
    if (avatar != null) {
      try {
        await File(avatar).delete();
      } catch (_) {}
    }
    notifyListeners();
  }

  UserModel _currentUser = _noUser;

  UserModel get currentUser => _currentUser;
}
