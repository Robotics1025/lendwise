import 'package:flutter/material.dart';

/// Colours from the Figma "App components" frame (LendWise App page).
abstract final class Lw {
  static const ink = Color(0xFF101814);
  static const text = Color(0xFF14201A);
  static const muted = Color(0xFF6B7570);
  static const faint = Color(0xFFA9B3AE);
  static const green = Color(0xFF1FA84A);
  static const greenDeep = Color(0xFF0F5132);
  static const greenText = Color(0xFF11602F);
  static const greenLight = Color(0xFF22C55E);
  static const tint = Color(0xFFEAF7EE);
  static const background = Color(0xFFF6F7F6);
  static const surface = Colors.white;
  static const line = Color(0xFFE4E9E6);
  static const divider = Color(0xFFECEFED);
  static const disabled = Color(0xFFE7EBE9);
  static const danger = Color(0xFFD93F3F);
  static const navy = Color(0xFF1A2E44);
  static const gold = Color(0xFFF5B638);
  static const blue = Color(0xFF2563EB);
  static const amberBg = Color(0xFFFFF7E6);
  static const amberText = Color(0xFF7A4B00);

  /// The Home card gradient (Figma "Hero card").
  static const heroGradient = LinearGradient(
    begin: Alignment(-0.8, -1),
    end: Alignment(0.8, 1),
    colors: [greenLight, greenDeep],
    stops: [0, 0.71],
  );

  /// Bank-card proportions (ISO ID-1) used by every money card.
  static const cardRatio = 1.586;

  static const navShadow = [
    BoxShadow(color: Color(0x380D1A14), blurRadius: 24, offset: Offset(0, 10)),
  ];
}

/// Text in DM Sans (the app theme's font) with Figma's 1.3 line height.
TextStyle lwText(
  double size, {
  FontWeight weight = FontWeight.w400,
  Color color = Lw.ink,
  double height = 1.3,
}) =>
    TextStyle(fontSize: size, fontWeight: weight, color: color, height: height);
