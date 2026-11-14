import 'dart:async';

import '../../data/phone_auth.dart';

/// Sends an SMS code and turns it into the proof the backend verifies.
class SmsCode {
  final PhoneAuthentication phone;
  final void Function(String idToken) onProof;
  final void Function() onSent;
  final void Function(String message) onError;
  String? _verificationId;

  SmsCode({
    required this.phone,
    required this.onProof,
    required this.onSent,
    required this.onError,
  });

  Future<void> send(String number) async {
    try {
      await phone.send(
        number: number,
        codeSent: (id) {
          _verificationId = id;
          onSent();
        },
        completed: onProof,
        failed: (error) =>
            onError(error is PhoneSendError ? error.message : _sendFailed),
      );
    } catch (_) {
      onError(_sendFailed);
    }
  }

  Future<void> confirm(String code) async {
    final id = _verificationId;
    if (id == null) return onError(_sendFailed);
    try {
      onProof(await phone.confirm(id, code));
    } catch (_) {
      onError('That code is wrong or has expired.');
    }
  }

  static const _sendFailed =
      "We couldn't send the SMS. Check the number and your connection, then try again.";
}

/// The national number a person types, as Firebase needs it, or null if it isn't a Uganda mobile.
String? internationalPhone(String raw) {
  var digits = raw.replaceAll(RegExp(r'[\s-]'), '');
  if (digits.startsWith('07')) digits = '+256${digits.substring(1)}';
  if (digits.startsWith('256')) digits = '+$digits';
  if (RegExp(r'^7\d{8}$').hasMatch(digits)) digits = '+256$digits';
  return RegExp(r'^\+2567\d{8}$').hasMatch(digits) ? digits : null;
}

/// Why a PIN would be refused, matching the backend's rule; null when it is acceptable.
String? pinProblem(String pin) {
  if (!RegExp(r'^\d{4}$').hasMatch(pin)) return 'Enter exactly 4 digits.';
  const digits = '0123456789';
  final reversed = digits.split('').reversed.join();
  if (pin.split('').toSet().length == 1 ||
      digits.contains(pin) ||
      reversed.contains(pin)) {
    return 'That PIN is too easy to guess. Choose another.';
  }
  return null;
}

/// A number from the phone's contacts as the app shows it (0772123456), or null if unusable.
String? localFromContact(String raw) {
  final number = internationalPhone(raw.replaceAll(RegExp(r'[()]'), ''));
  return number == null ? null : '0${number.substring(4)}';
}
