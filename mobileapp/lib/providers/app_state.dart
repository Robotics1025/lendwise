import 'dart:typed_data';
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../data/avatar_store.dart';
import '../data/models/user_model.dart';
import '../data/credit_api.dart';
import '../data/push_messaging.dart';
import 'notifications_state.dart';

class AppState extends ChangeNotifier {
  final CreditApi api;
  final FlutterSecureStorage storage;
  final PushMessaging push;
  late final NotificationsState notifications = NotificationsState(api);
  String? borrowingLimit;

  /// The whole `BorrowingLimit` from the last dashboard refresh: level, ladder, next step.
  Map<String, dynamic>? limitDetails;
  bool marketingOptIn = false;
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
    this.api.loadPendingKey = (fingerprint) async {
      final raw = await this.storage.read(key: 'credit_pending_commands');
      return raw == null
          ? null
          : (jsonDecode(raw) as Map<String, dynamic>)[fingerprint] as String?;
    };
    this.api.savePendingKey = (fingerprint, value) async {
      final raw = await this.storage.read(key: 'credit_pending_commands');
      final entries = raw == null
          ? <String, dynamic>{}
          : jsonDecode(raw) as Map<String, dynamic>;
      if (value == null) {
        entries.remove(fingerprint);
      } else {
        entries[fingerprint] = value;
      }
      await this.storage.write(
        key: 'credit_pending_commands',
        value: jsonEncode(entries),
      );
    };
  }

  Future<void> restoreSession() async {
    api.token = await storage.read(key: 'credit_session');
    if (api.token == null) return;
    try {
      await refreshAccount();
      unawaited(registerDevice());
    } on ApiException catch (error) {
      if (error.status != 401 && error.status != 403) rethrow;
      api.token = null;
      await storage.delete(key: 'credit_session');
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

  Future<bool> get firstOfferSeen async =>
      await storage.read(key: 'first_offer_seen') != null;

  Future<void> markFirstOfferSeen() =>
      storage.write(key: 'first_offer_seen', value: 'true');

  Future<bool> get biometricEnabled async =>
      await storage.read(key: 'biometric_enabled') == 'true';

  Future<void> setBiometricEnabled(bool enabled) =>
      storage.write(key: 'biometric_enabled', value: '$enabled');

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

  Future<void> signOut() async {
    await _unregisterDevice();
    await api.request('POST', '/v1/auth/logout');
    api.token = null;
    await storage.delete(key: 'credit_session');
    // The photo belongs to this borrower; the next person on this phone starts without it.
    await avatars.clearCache();
    avatarVersion = null;
    borrowingLimit = null;
    limitDetails = null;
    applications = [];
    loans = [];
    notifications.clear();
    notifyListeners();
  }

  UserModel _currentUser = const UserModel(
    id: '',
    fullName: '',
    email: '',
    phoneNumber: '',
    kycStatus: KycStatus.notStarted,
    creditLimit: 0,
  );

  UserModel get currentUser => _currentUser;
}
