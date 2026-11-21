import 'package:flutter/material.dart';

/// Colours taken from the Figma file "LendWise App · Light" and "LendWise App · Dark".
///
/// Each field is the colour a role uses in light mode and the colour the dark
/// page uses for the same layer. Names describe the role, not the hue.
@immutable
class LwColors extends ThemeExtension<LwColors> {
  const LwColors({
    required this.page,
    required this.splash,
    required this.surface,
    required this.surfaceMuted,
    required this.ink,
    required this.inkStrong,
    required this.inkSoft,
    required this.inkHint,
    required this.inkNavy,
    required this.inkPurple,
    required this.stepLabel,
    required this.fieldOutline,
    required this.codeBox,
    required this.codeBoxBorder,
    required this.codeBoxActive,
    required this.codeBoxFilledBorder,
    required this.referralCard,
    required this.referralBorder,
    required this.referralIconBg,
    required this.checkbox,
    required this.checkboxBorder,
    required this.disabledFill,
    required this.disabledInk,
    required this.secondaryFill,
    required this.sheetSecondary,
    required this.pad,
    required this.padKey,
    required this.padDelete,
    required this.gestureBar,
    required this.lavender,
    required this.loadingCard,
    required this.progressTrack,
    required this.stateGreen,
    required this.stateGreenInk,
    required this.outlineButton,
    required this.lockBg,
    required this.lockSubtitle,
    required this.lockRing,
    required this.sheet,
    required this.grabber,
    required this.shade,
    required this.backIcon,
    required this.resendInk,
  });

  final Color page;
  final Color splash;
  final Color surface;
  final Color surfaceMuted;
  final Color ink;
  final Color inkStrong;
  final Color inkSoft;
  final Color inkHint;
  final Color inkNavy;
  final Color inkPurple;
  final Color stepLabel;
  final Color fieldOutline;
  final Color codeBox;
  final Color codeBoxBorder;
  final Color codeBoxActive;
  final Color codeBoxFilledBorder;
  final Color referralCard;
  final Color referralBorder;
  final Color referralIconBg;
  final Color checkbox;
  final Color checkboxBorder;
  final Color disabledFill;
  final Color disabledInk;
  final Color secondaryFill;
  final Color sheetSecondary;
  final Color pad;
  final Color padKey;
  final Color padDelete;
  final Color gestureBar;
  final Color lavender;
  final Color loadingCard;
  final Color progressTrack;
  final Color stateGreen;
  final Color stateGreenInk;
  final Color outlineButton;
  final Color lockBg;
  final Color lockSubtitle;
  final Color lockRing;
  final Color sheet;
  final Color grabber;
  final Color shade;
  final Color backIcon;
  final Color resendInk;

  // Brand colours that do not change between modes.
  static const purple = Color(0xFF9135C7);
  static const yellow = Color(0xFFFFDA72);
  static const launchYellow = Color(0xFFFFCA52);
  static const coral = Color(0xFFE95A66);
  static const coralDot = Color(0xFFEA5363);
  static const yellowDot = Color(0xFFFFCE62);
  static const darkInkOnYellow = Color(0xFF211825);
  static const updateBlue = Color(0xFF2563EB);
  static const warnAmber = Color(0xFFE89B16);
  static const offlineGrey = Color(0xFF67736C);
  static const dashGrey = Color(0xFF6B7780);

  static const light = LwColors(
    page: Color(0xFFF0F0EF),
    splash: Color(0xFFFCFAFC),
    surface: Color(0xFFFFFFFF),
    surfaceMuted: Color(0xFFFFFFFF),
    ink: Color(0xFF211825),
    inkStrong: Color(0xFF14201A),
    inkSoft: Color(0xFF655B6D),
    inkHint: Color(0xFF8A949C),
    inkNavy: Color(0xFF0B2440),
    inkPurple: Color(0xFF612785),
    stepLabel: Color(0xFF9135C7),
    fieldOutline: Color(0xFF3E4C59),
    codeBox: Color(0xFFFFFFFF),
    codeBoxBorder: Color(0xFF8A949C),
    codeBoxActive: Color(0xFF0B2440),
    codeBoxFilledBorder: Color(0xFFD0BED8),
    referralCard: Color(0xFFF0E6F5),
    referralBorder: Color(0xFF8A949C),
    referralIconBg: Color(0xFFF1F4F7),
    checkbox: Color(0xFFF0E6F5),
    checkboxBorder: Color(0xFFF0E6F5),
    disabledFill: Color(0xFFEAE5EE),
    disabledInk: Color(0xFF62586A),
    secondaryFill: Color(0xFFE9E3EB),
    sheetSecondary: Color(0xFFF2EDF4),
    pad: Color(0xFFEDE7EF),
    padKey: Color(0xFFFFFFFF),
    padDelete: Color(0xFFE4D5EB),
    gestureBar: Color(0xFF211825),
    lavender: Color(0xFFF0E6F5),
    loadingCard: Color(0xFFF2E7F7),
    progressTrack: Color(0xFFF0E6F5),
    stateGreen: Color(0xFF1FA84A),
    stateGreenInk: Color(0xFFFFFFFF),
    outlineButton: Color(0xFFC9D2CD),
    lockBg: Color(0xFF0B2A18),
    lockSubtitle: Color(0xFFA7D9B8),
    lockRing: Color(0xFF86EFAC),
    sheet: Color(0xFFFFFFFF),
    grabber: Color(0xFFDCD4DF),
    shade: Color(0x8A17121D),
    backIcon: Color(0xFF0B2440),
    resendInk: Color(0xFF14201A),
  );

  static const dark = LwColors(
    page: Color(0xFF151218),
    splash: Color(0xFF151218),
    surface: Color(0xFF221E27),
    surfaceMuted: Color(0xFF2B2531),
    ink: Color(0xFFF6F1F8),
    inkStrong: Color(0xFFF6F1F8),
    inkSoft: Color(0xFFC5B9CD),
    inkHint: Color(0xFFC5B9CD),
    inkNavy: Color(0xFFF6F1F8),
    inkPurple: Color(0xFFF6F1F8),
    stepLabel: Color(0xFFDCB0F4),
    fieldOutline: Color(0xFF70319A),
    codeBox: Color(0xFF221E27),
    codeBoxBorder: Color(0xFFC5B9CD),
    codeBoxActive: Color(0xFFF6F1F8),
    codeBoxFilledBorder: Color(0xFF494050),
    referralCard: Color(0xFF2B2531),
    referralBorder: Color(0xFFC5B9CD),
    referralIconBg: Color(0xFF221E27),
    checkbox: Color(0xFF2B2531),
    checkboxBorder: Color(0xFF494050),
    disabledFill: Color(0xFF2B2531),
    disabledInk: Color(0xFFC5B9CD),
    secondaryFill: Color(0xFF2B2531),
    sheetSecondary: Color(0xFF2B2531),
    pad: Color(0xFF1C1820),
    padKey: Color(0xFF221E27),
    padDelete: Color(0xFF2B2531),
    gestureBar: Color(0xFFF6F1F8),
    lavender: Color(0xFF2B2531),
    loadingCard: Color(0xFF382747),
    progressTrack: Color(0xFF2B2531),
    stateGreen: Color(0xFF9B50C9),
    stateGreenInk: Color(0xFFF6F1F8),
    outlineButton: Color(0xFF494050),
    lockBg: Color(0xFF211B27),
    lockSubtitle: Color(0xFFDCB0F4),
    lockRing: Color(0xFF494050),
    sheet: Color(0xFF221E27),
    grabber: Color(0xFF2B2531),
    shade: Color(0x8A17121D),
    backIcon: Color(0xFFF6F1F8),
    resendInk: Color(0xFFF6F1F8),
  );

  @override
  LwColors copyWith() => this;

  @override
  LwColors lerp(ThemeExtension<LwColors>? other, double t) {
    if (other is! LwColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return LwColors(
      page: l(page, other.page),
      splash: l(splash, other.splash),
      surface: l(surface, other.surface),
      surfaceMuted: l(surfaceMuted, other.surfaceMuted),
      ink: l(ink, other.ink),
      inkStrong: l(inkStrong, other.inkStrong),
      inkSoft: l(inkSoft, other.inkSoft),
      inkHint: l(inkHint, other.inkHint),
      inkNavy: l(inkNavy, other.inkNavy),
      inkPurple: l(inkPurple, other.inkPurple),
      stepLabel: l(stepLabel, other.stepLabel),
      fieldOutline: l(fieldOutline, other.fieldOutline),
      codeBox: l(codeBox, other.codeBox),
      codeBoxBorder: l(codeBoxBorder, other.codeBoxBorder),
      codeBoxActive: l(codeBoxActive, other.codeBoxActive),
      codeBoxFilledBorder: l(codeBoxFilledBorder, other.codeBoxFilledBorder),
      referralCard: l(referralCard, other.referralCard),
      referralBorder: l(referralBorder, other.referralBorder),
      referralIconBg: l(referralIconBg, other.referralIconBg),
      checkbox: l(checkbox, other.checkbox),
      checkboxBorder: l(checkboxBorder, other.checkboxBorder),
      disabledFill: l(disabledFill, other.disabledFill),
      disabledInk: l(disabledInk, other.disabledInk),
      secondaryFill: l(secondaryFill, other.secondaryFill),
      sheetSecondary: l(sheetSecondary, other.sheetSecondary),
      pad: l(pad, other.pad),
      padKey: l(padKey, other.padKey),
      padDelete: l(padDelete, other.padDelete),
      gestureBar: l(gestureBar, other.gestureBar),
      lavender: l(lavender, other.lavender),
      loadingCard: l(loadingCard, other.loadingCard),
      progressTrack: l(progressTrack, other.progressTrack),
      stateGreen: l(stateGreen, other.stateGreen),
      stateGreenInk: l(stateGreenInk, other.stateGreenInk),
      outlineButton: l(outlineButton, other.outlineButton),
      lockBg: l(lockBg, other.lockBg),
      lockSubtitle: l(lockSubtitle, other.lockSubtitle),
      lockRing: l(lockRing, other.lockRing),
      sheet: l(sheet, other.sheet),
      grabber: l(grabber, other.grabber),
      shade: l(shade, other.shade),
      backIcon: l(backIcon, other.backIcon),
      resendInk: l(resendInk, other.resendInk),
    );
  }
}

extension LwTheme on BuildContext {
  LwColors get lw => Theme.of(this).extension<LwColors>()!;
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
}
