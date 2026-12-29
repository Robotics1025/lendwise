import 'package:flutter/foundation.dart';

/// What the sign-up and log-in screens need from the backend.
///
/// The production implementation talks to Firebase phone auth and the
/// LendWise API; [DevAuthGateway] lets the screens run on their own.
abstract class AuthGateway {
  /// True when an account already exists for [phone] (+256 form).
  Future<bool> accountExists(String phone);

  /// After [verifyCode]: true when this number already has an account and PIN.
  Future<bool> hasPin();

  /// Sends the SMS code to [phone].
  Future<void> sendCode(String phone);

  /// Checks the SMS [code]; false when it is wrong.
  Future<bool> verifyCode(String phone, String code);

  /// Creates the account with the chosen [pin].
  Future<void> createAccount({
    required String phone,
    required String pin,
    String? referralCode,
    required bool marketingConsent,
  });

  /// Signs in an existing borrower; false when the PIN is wrong.
  Future<bool> logIn({required String phone, required String pin});

  /// Changes the PIN; false when [current] is wrong.
  Future<bool> changePin(String current, String next);
}

/// Used until the API client is connected: every code and PIN is accepted.
class DevAuthGateway implements AuthGateway {
  @override
  Future<bool> accountExists(String phone) async => false;

  @override
  Future<bool> hasPin() async => false;

  @override
  Future<void> sendCode(String phone) async {}

  @override
  Future<bool> verifyCode(String phone, String code) async => code.length == 6;

  @override
  Future<void> createAccount({
    required String phone,
    required String pin,
    String? referralCode,
    required bool marketingConsent,
  }) => Future<void>.delayed(const Duration(milliseconds: 1400));

  @override
  Future<bool> logIn({required String phone, required String pin}) async =>
      pin.length == 4;

  @override
  Future<bool> changePin(String current, String next) async => true;
}

/// What the borrower has typed across the sign-up and log-in screens.
class AuthFlow extends ChangeNotifier {
  AuthFlow(this.gateway);

  final AuthGateway gateway;

  /// The 9 digits after +256.
  String digits = '';
  String? referralCode;
  bool marketingConsent = false;
  bool termsAccepted = false;
  String code = '';
  String pin = '';

  String get phone => '+256$digits';

  /// "701 648 706"
  String get spaced => formatUgandaDigits(digits);

  bool get phoneComplete => digits.length == 9 && digits.startsWith('7');

  void setDigits(String value) {
    var d = value.replaceAll(RegExp(r'\D'), '');
    if (d.startsWith('256') && d.length > 9) {
      d = d.substring(3);
    }
    while (d.startsWith('0')) {
      d = d.substring(1);
    }
    if (d.length > 9) d = d.substring(0, 9);
    digits = d;
    notifyListeners();
  }

  void setReferral(String? value) {
    var cleaned = value
        ?.trim()
        .replaceAll(RegExp(r'[\s+]'), '')
        .toUpperCase();
    if (cleaned != null &&
        cleaned.length == 8 &&
        cleaned.startsWith('LW') &&
        RegExp(r'^[A-Z0-9]+$').hasMatch(cleaned)) {
      cleaned = 'LW-${cleaned.substring(2)}';
    }
    referralCode = (cleaned == null || cleaned.isEmpty) ? null : cleaned;
    notifyListeners();
  }

  void toggleConsent() {
    marketingConsent = !marketingConsent;
    notifyListeners();
  }

  void toggleTerms() {
    termsAccepted = !termsAccepted;
    notifyListeners();
  }

  void reset() {
    digits = '';
    referralCode = null;
    marketingConsent = false;
    termsAccepted = false;
    code = '';
    pin = '';
    notifyListeners();
  }
}

String formatUgandaDigits(String d) {
  final b = StringBuffer();
  for (var i = 0; i < d.length; i++) {
    if (i == 3 || i == 6) b.write(' ');
    b.write(d[i]);
  }
  return b.toString();
}
