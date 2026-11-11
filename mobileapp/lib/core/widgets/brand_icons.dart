import 'package:flutter/material.dart';

import 'lendwise_ui.dart';

import 'phosphor_icons.dart';

export 'phosphor_icons.dart';

/// Accent colours for icon groups, so each menu section reads at a glance.
enum IconTone { green, teal, navy, amber, danger }

extension IconToneColor on IconTone {
  Color of(BuildContext context) => switch (this) {
    IconTone.green => context.lw.brandGreenText,
    IconTone.teal =>
      context.isDark ? const Color(0xFF5EEAD4) : const Color(0xFF0F8B8D),
    IconTone.navy =>
      context.isDark ? const Color(0xFFB4C6FC) : const Color(0xFF1A2E44),
    IconTone.amber =>
      context.isDark ? const Color(0xFFFCD34D) : const Color(0xFFB7791F),
    IconTone.danger => context.lw.danger,
  };
}

/// A two-tone icon: a solid outline over a soft fill of the same colour.
class BrandIcon extends StatelessWidget {
  final DuoIcon icon;
  final IconTone tone;
  final Color? color;
  final double size;
  const BrandIcon(
    this.icon, {
    super.key,
    this.tone = IconTone.green,
    this.color,
    this.size = 28,
  });

  @override
  Widget build(BuildContext context) {
    final paint = color ?? tone.of(context);
    return Semantics(
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: size,
        child: Stack(
          alignment: Alignment.center,
          children: [
            Icon(icon.fill, size: size, color: paint.withValues(alpha: 0.28)),
            Icon(icon.outline, size: size, color: paint),
          ],
        ),
      ),
    );
  }
}

/// A rounded tile holding a two-tone icon, as used on the menu and in lists.
class IconTile extends StatelessWidget {
  final DuoIcon icon;
  final IconTone tone;
  final double size;
  final bool raised;
  const IconTile(
    this.icon, {
    super.key,
    this.tone = IconTone.green,
    this.size = 60,
    this.raised = true,
  });

  @override
  Widget build(BuildContext context) {
    final color = tone.of(context);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: raised
            ? (context.isDark ? context.lw.surfaceRaised : context.lw.surface)
            : color.withValues(alpha: context.isDark ? 0.16 : 0.10),
        borderRadius: BorderRadius.circular(size * 0.28),
        boxShadow: raised ? softShadow(context) : null,
      ),
      alignment: Alignment.center,
      child: BrandIcon(icon, color: color, size: size * 0.5),
    );
  }
}
