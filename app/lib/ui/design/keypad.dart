import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import 'tokens.dart';

/// Figma "Number pad": white keys on grey, 1 to 9, 0 and delete. Used for the SMS code and
/// the PIN so the system keyboard never covers the screen.
class LwKeypad extends StatelessWidget {
  final ValueChanged<String> onDigit;
  final VoidCallback onDelete;
  const LwKeypad({super.key, required this.onDigit, required this.onDelete});

  @override
  Widget build(BuildContext context) => Container(
    color: const Color(0xFFD2D6DB),
    padding: EdgeInsets.fromLTRB(
      6,
      8,
      6,
      8 + MediaQuery.paddingOf(context).bottom,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final row in const [
          ['1', '2', '3'],
          ['4', '5', '6'],
          ['7', '8', '9'],
          ['', '0', '<'],
        ])
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Row(
              children: [
                for (var i = 0; i < 3; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  Expanded(child: _key(row[i])),
                ],
              ],
            ),
          ),
      ],
    ),
  );

  Widget _key(String label) {
    if (label.isEmpty) return const SizedBox(height: 48);
    final delete = label == '<';
    return Semantics(
      button: true,
      label: delete ? 'Delete' : label,
      excludeSemantics: true,
      child: Material(
        color: delete ? Colors.transparent : Colors.white,
        borderRadius: BorderRadius.circular(6),
        child: InkWell(
          key: ValueKey('key-$label'),
          borderRadius: BorderRadius.circular(6),
          onTap: () {
            HapticFeedback.selectionClick();
            delete ? onDelete() : onDigit(label);
          },
          child: SizedBox(
            height: 48,
            child: Center(
              child: delete
                  ? const Icon(LucideIcons400.delete, size: 24, color: Lw.text)
                  : Text(
                      label,
                      style: lwText(
                        24,
                        weight: FontWeight.w500,
                        color: Lw.text,
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Figma "PIN": four dots, filled as digits are typed. Shakes when [error] is set.
class LwPinDots extends StatelessWidget {
  final int filled;
  final int length;
  final bool error;
  const LwPinDots({
    super.key,
    required this.filled,
    this.length = 4,
    this.error = false,
  });

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    key: ValueKey(error),
    tween: Tween(begin: error ? 1 : 0, end: 0),
    duration: const Duration(milliseconds: 420),
    builder: (_, t, child) => Transform.translate(
      offset: Offset(math.sin(t * math.pi * 6) * 10 * t, 0),
      child: child,
    ),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 0; i < length; i++) ...[
          if (i > 0) const SizedBox(width: 22),
          AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: i < filled ? (error ? Lw.danger : Lw.ink) : Colors.white,
              border: Border.all(
                color: i < filled
                    ? (error ? Lw.danger : Lw.ink)
                    : const Color(0xFFA9B3AE),
                width: 1.5,
              ),
            ),
          ),
        ],
      ],
    ),
  );
}

/// Figma "Code": six boxes in two groups of three; the next box to fill has a dark border.
class LwCodeBoxes extends StatelessWidget {
  final String code;
  final bool error;
  const LwCodeBoxes({super.key, required this.code, this.error = false});

  @override
  Widget build(BuildContext context) {
    Widget box(int i) {
      final current = i == code.length;
      final char = i < code.length ? code[i] : '';
      return AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        width: 44,
        height: 60,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: error
                ? Lw.danger
                : current
                ? const Color(0xFF0B2440)
                : const Color(0xFF8A949C),
            width: current || error ? 2 : 1,
          ),
        ),
        child: Text(char, style: lwText(24, weight: FontWeight.w600)),
      );
    }

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 0; i < 3; i++) ...[
          if (i > 0) const SizedBox(width: 8),
          box(i),
        ],
        const SizedBox(width: 8),
        Container(width: 10, height: 2, color: const Color(0xFF6B7780)),
        const SizedBox(width: 8),
        for (var i = 3; i < 6; i++) ...[
          if (i > 3) const SizedBox(width: 8),
          box(i),
        ],
      ],
    );
  }
}
