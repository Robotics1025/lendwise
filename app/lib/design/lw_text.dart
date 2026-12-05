import 'package:flutter/painting.dart';

/// DM Sans at optical size 14, as every text layer in the Figma file uses.
///
/// [height] is the Figma line height (1.3 or 1.35); `null` means Figma's
/// "normal" line height.
TextStyle lwText(
  double size, {
  FontWeight weight = FontWeight.w400,
  Color? color,
  double? height,
  TextDecoration? decoration,
}) {
  return TextStyle(
    fontFamily: 'DM Sans',
    fontSize: size,
    fontWeight: weight,
    fontVariations: [
      const FontVariation('opsz', 14),
      FontVariation('wght', weight.value.toDouble()),
    ],
    color: color,
    height: height,
    decoration: decoration,
    decorationColor: color,
    leadingDistribution: TextLeadingDistribution.even,
  );
}
