import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// The "21 · Automatic checks" layout: section title with a divider, a white
/// icon tile, a 30 px title, body text, an optional white note, and up to two
/// left-aligned buttons at the bottom.
class CheckStatusScreen extends StatelessWidget {
  const CheckStatusScreen({
    super.key,
    required this.section,
    required this.icon,
    required this.title,
    required this.body,
    this.note,
    this.primary,
    this.onPrimary,
    this.secondary,
    this.onSecondary,
    this.busy = false,
  });

  final String section;
  final String icon;
  final String title;
  final String body;
  final String? note;
  final String? primary;
  final VoidCallback? onPrimary;
  final String? secondary;
  final VoidCallback? onSecondary;

  /// Shows a slow turning ring around the icon while a check runs.
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink2 = context.c(0x62566C);
    final iconColor = context.isDark
        ? const Color(0xFFE0B3F7)
        : const Color(0xFF65258A);
    Widget button(String label, VoidCallback? onTap, bool yellow) => Padding(
      padding: const EdgeInsets.only(top: 8),
      child: LwPressable(
        onTap: onTap,
        child: Container(
          height: 49,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            color: yellow ? LwColors.yellow : c.surface,
            borderRadius: BorderRadius.circular(10),
          ),
          alignment: Alignment.centerLeft,
          child: Text(
            label,
            style: lwText(
              16,
              weight: FontWeight.w600,
              color: yellow ? LwColors.darkInkOnYellow : c.ink,
              height: 1.35,
            ),
          ),
        ),
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 14, 24, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                section,
                style: lwText(
                  17,
                  weight: FontWeight.w600,
                  color: c.ink,
                  height: 1.35,
                ),
              ),
              const SizedBox(height: 19),
              Container(height: 1, color: context.c(0xEBE2ED)),
              const SizedBox(height: 43),
              Align(
                alignment: Alignment.centerLeft,
                child: SizedBox(
                  width: 44,
                  height: 44,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Container(
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      if (busy) const _Spinner(),
                      LwSvg(icon, width: 24, height: 24, color: iconColor),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 23),
              Text(
                title,
                style: lwText(
                  30,
                  weight: FontWeight.w700,
                  color: c.ink,
                  height: 1.35,
                ),
              ),
              const SizedBox(height: 12),
              Text(body, style: lwText(16, color: ink2, height: 1.35)),
              if (note != null) ...[
                const SizedBox(height: 26),
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 17, 16, 17),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    note!,
                    style: lwText(15, color: ink2, height: 1.35),
                  ),
                ),
              ],
              const Spacer(),
              if (primary != null) button(primary!, onPrimary, true),
              if (secondary != null) button(secondary!, onSecondary, false),
            ],
          ),
        ),
      ),
    );
  }
}

class _Spinner extends StatefulWidget {
  const _Spinner();

  @override
  State<_Spinner> createState() => _SpinnerState();
}

class _SpinnerState extends State<_Spinner>
    with SingleTickerProviderStateMixin {
  late final _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1400),
  )..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RotationTransition(
    turns: _c,
    child: const SizedBox(
      width: 44,
      height: 44,
      child: CircularProgressIndicator(
        strokeWidth: 2,
        value: 0.25,
        color: Color(0xFF8839B7),
      ),
    ),
  );
}
