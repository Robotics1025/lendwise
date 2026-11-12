import 'package:flutter/material.dart';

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

/// The network's badge in its own colours. Replace with the operators' official logo files
/// from their brand kits when the partnership agreements allow it.
class NetworkBadge extends StatelessWidget {
  final MobileNetwork? network;
  final double size;
  const NetworkBadge(this.network, {super.key, this.size = 44});

  @override
  Widget build(BuildContext context) {
    final (background, foreground, text) = switch (network) {
      MobileNetwork.mtn => (
        const Color(0xFFFFCB05),
        const Color(0xFF1A1A1A),
        'MTN',
      ),
      MobileNetwork.airtel => (const Color(0xFFE40000), Colors.white, 'airtel'),
      null => (
        Theme.of(context).colorScheme.surfaceContainerHighest,
        Theme.of(context).colorScheme.onSurfaceVariant,
        '',
      ),
    };
    final drawn = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(size * 0.26),
      ),
      child: network == null
          ? Icon(
              Icons.phone_iphone_rounded,
              color: foreground,
              size: size * 0.5,
            )
          : FittedBox(
              child: Padding(
                padding: EdgeInsets.all(size * 0.12),
                child: Text(
                  text,
                  style: TextStyle(
                    color: foreground,
                    fontWeight: FontWeight.w900,
                    fontSize: size * 0.34,
                    letterSpacing: network == MobileNetwork.mtn ? 0.5 : 0,
                    fontStyle: network == MobileNetwork.airtel
                        ? FontStyle.italic
                        : FontStyle.normal,
                  ),
                ),
              ),
            ),
    );
    final file = switch (network) {
      MobileNetwork.mtn => 'assets/brand/networks/mtn.png',
      MobileNetwork.airtel => 'assets/brand/networks/airtel.png',
      null => null,
    };
    return Semantics(
      label: network?.label ?? 'Mobile money',
      excludeSemantics: true,
      child: file == null
          ? drawn
          : Container(
              // A hairline so the white Airtel badge still shows on white cards.
              foregroundDecoration: BoxDecoration(
                borderRadius: BorderRadius.circular(size * 0.26),
                border: Border.all(color: const Color(0x1F000000)),
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(size * 0.26),
                child: Image.asset(
                  file,
                  width: size,
                  height: size,
                  fit: BoxFit.cover,
                  // Until the official logo file is added, draw the badge.
                  errorBuilder: (_, _, _) => drawn,
                ),
              ),
            ),
    );
  }
}
