import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../data/models/user_model.dart';
import '../data/models/loan_model.dart';
import '../data/credit_api.dart';

class AppState extends ChangeNotifier {
  final CreditApi api;
  final FlutterSecureStorage storage;
  String? borrowingLimit;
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

  /// Ask Mobile Money to collect [amount]; the borrower approves it on their phone.
  Future<Map<String, dynamic>> repay(String loanId, String amount) async {
    final loan = await api.request(
      'POST',
      '/v1/me/loans/$loanId/repayments',
      body: {'amount': amount},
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

  AppState({CreditApi? api, FlutterSecureStorage? storage})
    : api = api ?? CreditApi(),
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

  Future<String?> get avatarPath => storage.read(key: 'avatar_path');

  Future<void> setAvatarPath(String path) async {
    await storage.write(key: 'avatar_path', value: path);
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
    await api.request('POST', '/v1/auth/logout');
    api.token = null;
    await storage.delete(key: 'credit_session');
    borrowingLimit = null;
    applications = [];
    loans = [];
    _activeLoan = null;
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

  LoanModel? _activeLoan;
  double _requestedAmount = 100000.0;
  int _selectedTenorMonths = 6;
  PayoutChannel _selectedPayoutChannel = PayoutChannel.mtnMoMo;
  String _destinationPhone = '';
  String _destinationAccountName = '';

  UserModel get currentUser => _currentUser;
  LoanModel? get activeLoan => _activeLoan;
  double get requestedAmount => _requestedAmount;
  int get selectedTenorMonths => _selectedTenorMonths;
  PayoutChannel get selectedPayoutChannel => _selectedPayoutChannel;
  String get destinationPhone => _destinationPhone;
  String get destinationAccountName => _destinationAccountName;
  bool get isLoading => false;

  void setRequestedAmount(double amount) {
    _requestedAmount = amount;
    notifyListeners();
  }

  void setSelectedTenorMonths(int months) {
    _selectedTenorMonths = months;
    notifyListeners();
  }

  void setSelectedPayoutChannel(PayoutChannel channel) {
    _selectedPayoutChannel = channel;
    notifyListeners();
  }

  void setDestinationPhone(String phone) {
    _destinationPhone = phone;
    notifyListeners();
  }

  void setDestinationAccountName(String name) {
    _destinationAccountName = name;
    notifyListeners();
  }

  void updateKycStatus(KycStatus status) {
    _currentUser = _currentUser.copyWith(kycStatus: status);
    notifyListeners();
  }

  void savePersonalInfo({
    required String fullName,
    required String nin,
    required String dob,
  }) {
    _currentUser = _currentUser.copyWith(fullName: fullName, nin: nin);
    notifyListeners();
  }

  Future<void> submitLoanApplication() async {
    throw const ApiException(
      'Use the application form to request a server quote and submit for review.',
    );
  }

  Future<void> confirmDisbursement() async {
    throw const ApiException('Disbursement is not available yet.');
  }

  Future<void> makeRepayment(double amount) async {
    throw const ApiException('Repayments are not available yet.');
  }

  void resetLoanForDemo() {
    _activeLoan = null;
    notifyListeners();
  }
}
