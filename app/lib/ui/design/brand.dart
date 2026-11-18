import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'tokens.dart';

/// The LendWise mark from Figma ("Mark", 88 x 90.3).
class LwMark extends StatelessWidget {
  final double height;
  final Color? color;
  const LwMark({super.key, this.height = 40, this.color});

  @override
  Widget build(BuildContext context) => SvgPicture.asset(
    'assets/brand/mark.svg',
    height: height,
    colorFilter: color == null
        ? null
        : ColorFilter.mode(color!, BlendMode.srcIn),
    semanticsLabel: 'LendWise',
  );
}

/// Figma "App/Logo · on light" / "on dark": the mark and the word LendWise.
class LwLogo extends StatelessWidget {
  final bool onDark;
  final double size;
  const LwLogo({super.key, this.onDark = false, this.size = 40});

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      LwMark(height: size, color: onDark ? Colors.white : null),
      SizedBox(width: size / 4),
      Text(
        'LendWise',
        style: lwText(
          size * 0.6,
          weight: FontWeight.w700,
          color: onDark ? Colors.white : Lw.navy,
          height: 1,
        ),
      ),
    ],
  );
}
