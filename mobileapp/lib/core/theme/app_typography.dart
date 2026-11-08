import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'app_colors.dart';

class AppTypography {
  static TextStyle displayLarge = GoogleFonts.roboto(
    fontSize: 36,
    fontWeight: FontWeight.bold,
    color: AppColors.primary,
    height: 1.25,
  );

  static TextStyle headingLarge = GoogleFonts.roboto(
    fontSize: 32,
    fontWeight: FontWeight.bold,
    color: Colors.white,
    height: 1.25,
  );

  static TextStyle headingMedium = GoogleFonts.roboto(
    fontSize: 24,
    fontWeight: FontWeight.bold,
    color: AppColors.primary,
    height: 1.25,
  );

  static TextStyle headingSmall = GoogleFonts.roboto(
    fontSize: 20,
    fontWeight: FontWeight.bold,
    color: AppColors.darkText,
    height: 1.25,
  );

  static TextStyle titleMedium = GoogleFonts.roboto(
    fontSize: 18,
    fontWeight: FontWeight.bold,
    color: AppColors.darkText,
    height: 1.25,
  );

  static TextStyle titleSmall = GoogleFonts.roboto(
    fontSize: 16,
    fontWeight: FontWeight.bold,
    color: AppColors.darkText,
    height: 1.25,
  );

  static TextStyle bodyLarge = GoogleFonts.roboto(
    fontSize: 16,
    fontWeight: FontWeight.normal,
    color: AppColors.bodyGray,
    height: 1.25,
  );

  static TextStyle bodyMedium = GoogleFonts.roboto(
    fontSize: 14,
    fontWeight: FontWeight.normal,
    color: AppColors.mutedGray,
    height: 1.25,
  );

  static TextStyle bodySmall = GoogleFonts.roboto(
    fontSize: 13,
    fontWeight: FontWeight.normal,
    color: AppColors.bodyGray,
    height: 1.25,
  );

  static TextStyle labelLarge = GoogleFonts.roboto(
    fontSize: 16,
    fontWeight: FontWeight.bold,
    color: Colors.white,
    height: 1.25,
  );

  static TextStyle labelSmall = GoogleFonts.roboto(
    fontSize: 12,
    fontWeight: FontWeight.normal,
    color: AppColors.bodyGray,
    height: 1.25,
  );

  static TextStyle caption = GoogleFonts.roboto(
    fontSize: 11,
    fontWeight: FontWeight.normal,
    color: AppColors.captionGray,
    height: 1.25,
  );
}
