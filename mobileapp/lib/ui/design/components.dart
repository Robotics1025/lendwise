import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import 'tokens.dart';

enum LwButtonKind { primary, secondary, white, danger }

/// The four Figma buttons: 56 tall, 16 radius, DM Sans SemiBold 17.
class LwButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final LwButtonKind kind;
  final bool busy;
  final IconData? trailing;
  const LwButton(
    this.label, {
    super.key,
    this.onPressed,
    this.kind = LwButtonKind.primary,
    this.busy = false,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = switch (kind) {
      LwButtonKind.primary => (Lw.green, Colors.white, null),
      LwButtonKind.secondary => (Colors.white, Lw.text, Lw.line),
      LwButtonKind.white => (Colors.white, const Color(0xFF0B2A18), null),
      LwButtonKind.danger => (Lw.danger, Colors.white, null),
    };
    final enabled = onPressed != null && !busy;
    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      excludeSemantics: true,
      child: AnimatedOpacity(
        duration: const Duration(milliseconds: 160),
        opacity: onPressed == null ? 0.45 : 1,
        child: Material(
          color: bg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: border == null
                ? BorderSide.none
                : BorderSide(color: border, width: 1.5),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: enabled ? onPressed : null,
            child: SizedBox(
              height: 56,
              width: double.infinity,
              child: Center(
                child: busy
                    ? SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.4,
                          color: fg,
                        ),
                      )
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            label,
                            style: lwText(
                              17,
                              weight: FontWeight.w600,
                              color: fg,
                            ),
                          ),
                          if (trailing != null) ...[
                            const SizedBox(width: 8),
                            Icon(trailing, size: 18, color: fg),
                          ],
                        ],
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One tab of the floating navigation bar.
typedef LwNavTab = ({IconData icon, String label});

const lwNavTabs = <LwNavTab>[
  (icon: LucideIcons400.house, label: 'Home'),
  (icon: LucideIcons400.banknote, label: 'Loans'),
  (icon: LucideIcons400.messageCircle, label: 'Help'),
  (icon: LucideIcons400.user, label: 'Account'),
];

/// Figma "App/Nav": a dark floating pill (358 x 66, radius 33); the selected tab is a
/// green pill with its label, the others show only their icon.
class LwFloatingNav extends StatelessWidget {
  final int index;
  final ValueChanged<int> onTap;
  const LwFloatingNav({super.key, required this.index, required this.onTap});

  @override
  Widget build(BuildContext context) => Container(
    height: 66,
    padding: const EdgeInsets.symmetric(horizontal: 10),
    decoration: BoxDecoration(
      color: Lw.ink,
      borderRadius: BorderRadius.circular(33),
      boxShadow: Lw.navShadow,
    ),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [for (var i = 0; i < lwNavTabs.length; i++) _tab(i)],
    ),
  );

  Widget _tab(int i) {
    final tab = lwNavTabs[i];
    final selected = i == index;
    return Semantics(
      button: true,
      selected: selected,
      label: tab.label,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => onTap(i),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOutCubic,
          height: 48,
          padding: EdgeInsets.symmetric(horizontal: selected ? 16 : 14),
          decoration: BoxDecoration(
            color: selected ? Lw.green : Colors.transparent,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                tab.icon,
                size: 22,
                color: selected ? Colors.white : const Color(0xFFB5BDB9),
              ),
              AnimatedSize(
                duration: const Duration(milliseconds: 260),
                curve: Curves.easeOutCubic,
                child: selected
                    ? Padding(
                        padding: const EdgeInsets.only(left: 8),
                        child: Text(
                          tab.label,
                          style: lwText(
                            15,
                            weight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      )
                    : const SizedBox.shrink(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A white rounded card (radius 22) used for lists and panels.
class LwPanel extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  const LwPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.onTap,
  });

  @override
  Widget build(BuildContext context) => Material(
    color: Lw.surface,
    borderRadius: BorderRadius.circular(22),
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: onTap,
      child: Padding(padding: padding, child: child),
    ),
  );
}

/// Section title with an optional "See all" link (Figma "Section").
class LwSectionHeader extends StatelessWidget {
  final String title;
  final String? action;
  final VoidCallback? onAction;
  const LwSectionHeader(this.title, {super.key, this.action, this.onAction});

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Text(title, style: lwText(18, weight: FontWeight.w700)),
      ),
      if (action != null)
        GestureDetector(
          onTap: onAction,
          child: Text(
            action!,
            style: lwText(14, weight: FontWeight.w600, color: Lw.green),
          ),
        ),
    ],
  );
}

/// Fades and lifts its child in, [delay] after the screen opens.
class LwRise extends StatelessWidget {
  final Widget child;
  final int delay;
  final double distance;
  const LwRise({
    super.key,
    required this.child,
    this.delay = 0,
    this.distance = 18,
  });

  @override
  Widget build(BuildContext context) {
    final off = MediaQuery.disableAnimationsOf(context);
    const motion = 420;
    final total = delay + motion;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: off ? 0 : total),
      builder: (context, t, child) {
        final local = off
            ? 1.0
            : Curves.easeOutCubic.transform(
                ((t * total - delay) / motion).clamp(0, 1),
              );
        return Opacity(
          opacity: local,
          child: Transform.translate(
            offset: Offset(0, distance * (1 - local)),
            child: child,
          ),
        );
      },
      child: child,
    );
  }
}

/// An amount that counts up to [value] (in shillings) when it first shows or changes.
class LwCountUp extends StatelessWidget {
  final num value;
  final TextStyle style;
  final String Function(int) format;
  const LwCountUp({
    super.key,
    required this.value,
    required this.style,
    required this.format,
  });

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(begin: 0, end: value.toDouble()),
    duration: Duration(
      milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 900,
    ),
    curve: Curves.easeOutCubic,
    builder: (context, v, _) => Text(format(v.round()), style: style),
  );
}
