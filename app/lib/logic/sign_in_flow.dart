import 'package:flutter/foundation.dart';

import '../data/phone_auth.dart';
import 'sms_code.dart';

/// What the PIN screen is for.
enum PinMode { create, enter, reset }

/// The phone number, the SMS proof and the PIN step, shared by the sign-in screens.
class SignInFlow extends ChangeNotifier {
  final PhoneAuthentication phone;
  SignInFlow(this.phone);

  /// +256... form, set on the phone screen.
  String number = '';

  /// The number as typed, for "Enter the code sent to 070-...".
  String typed = '';

  /// Firebase's proof that the borrower owns [number]; sent to the API with the PIN.
  String? idToken;

  /// Set after the code: create a PIN for a new account, or enter the existing one.
  PinMode pinMode = PinMode.create;

  /// True when the borrower chose "Forgot PIN?": the next code leads to a new PIN.
  bool resetting = false;

  late final SmsCode sms = SmsCode(
    phone: phone,
    onProof: (token) => _proof?.call(token),
    onSent: () => _sent?.call(),
    onError: (message) => _error?.call(message),
  );

  void Function(String idToken)? _proof;
  void Function()? _sent;
  void Function(String message)? _error;

  /// The screen showing now listens for the SMS result.
  void listen({
    void Function(String idToken)? proof,
    void Function()? sent,
    void Function(String message)? error,
  }) {
    _proof = proof;
    _sent = sent;
    _error = error;
  }

  void reset() {
    number = '';
    typed = '';
    idToken = null;
    pinMode = PinMode.create;
    resetting = false;
  }
}
