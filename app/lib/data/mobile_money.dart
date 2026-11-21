
/// Uganda mobile money networks LendWise can collect from and pay to.
enum MobileNetwork { mtn, airtel }

// Prefixes after +256, the same rule the backend uses.
const _mtn = {'76', '77', '78', '79', '39'};
const _airtel = {'70', '74', '75'};

/// A number typed as 07XXXXXXXX, 7XXXXXXXX, 2567XXXXXXXX or +2567XXXXXXXX, as +2567XXXXXXXX.
/// Null until it is a complete Uganda mobile number.
String? normaliseMsisdn(String raw) {
  final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
  final local = switch (digits) {
    _ when digits.startsWith('256') => digits.substring(3),
    _ when digits.startsWith('0') => digits.substring(1),
    _ => digits,
  };
  return RegExp(r'^[37]\d{8}$').hasMatch(local) ? '+256$local' : null;
}

/// The network from the first digits, as soon as they are typed (before the number is complete).
MobileNetwork? networkOf(String raw) {
  final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
  final local = digits.startsWith('256')
      ? digits.substring(3)
      : digits.startsWith('0')
      ? digits.substring(1)
      : digits;
  if (local.length < 2) return null;
  final prefix = local.substring(0, 2);
  if (_mtn.contains(prefix)) return MobileNetwork.mtn;
  if (_airtel.contains(prefix)) return MobileNetwork.airtel;
  return null;
}

MobileNetwork? networkNamed(Object? name) => switch ('$name'.toUpperCase()) {
  'MTN' => MobileNetwork.mtn,
  'AIRTEL' => MobileNetwork.airtel,
  _ => null,
};

extension MobileNetworkName on MobileNetwork {
  String get label => switch (this) {
    MobileNetwork.mtn => 'MTN Mobile Money',
    MobileNetwork.airtel => 'Airtel Money',
  };
}

/// "0772 123 456" from +256772123456.
String displayMsisdn(String msisdn) {
  final digits = msisdn.replaceAll(RegExp(r'[^0-9]'), '');
  final local = digits.startsWith('256') ? '0${digits.substring(3)}' : digits;
  if (local.length != 10) return msisdn;
  return '${local.substring(0, 4)} ${local.substring(4, 7)} ${local.substring(7)}';
}
