import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'lw_colors.dart';

ThemeData lwTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final colors = dark ? LwColors.dark : LwColors.light;
  return ThemeData(
    brightness: brightness,
    useMaterial3: true,
    fontFamily: 'DM Sans',
    scaffoldBackgroundColor: colors.page,
    colorScheme: ColorScheme.fromSeed(
      seedColor: LwColors.purple,
      brightness: brightness,
      surface: colors.surface,
    ),
    splashFactory: InkSparkle.splashFactory,
    appBarTheme: AppBarTheme(
      systemOverlayStyle: dark
          ? SystemUiOverlayStyle.light.copyWith(
              statusBarColor: Colors.transparent,
            )
          : SystemUiOverlayStyle.dark.copyWith(
              statusBarColor: Colors.transparent,
            ),
    ),
    extensions: [colors],
  );
}

/// The Figma prototype's "Dissolve" transition, with its duration.
Widget lwDissolve(
  BuildContext context,
  Animation<double> animation,
  Animation<double> secondary,
  Widget child,
) => FadeTransition(
  opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
  child: child,
);
