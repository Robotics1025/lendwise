import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// The app theme: DM Sans everywhere, white pages, LendWise green.
ThemeData lendwiseTheme() => ThemeData(
  useMaterial3: true,
  fontFamily: GoogleFonts.dmSans().fontFamily,
  colorScheme: ColorScheme.fromSeed(
    seedColor: Lw.green,
    primary: Lw.green,
    surface: Colors.white,
  ),
  scaffoldBackgroundColor: Colors.white,
);
