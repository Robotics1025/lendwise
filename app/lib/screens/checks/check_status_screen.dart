import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// The "21 · Automatic checks" layout: section title with a divider, a large
/// animated icon tile, centred title, body and note, and up to two buttons
/// side by side at the bottom.
class CheckStatusScreen extends StatefulWidget {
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
    this.onBack,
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

  /// Back arrow in the header, and what the system back gesture does.
  final VoidCallback? onBack;

  /// Shows a slow turning ring around the icon while a check runs.
  final bool busy;

  @override
  State<CheckStatusScreen> createState() => _CheckStatusScreenState();
}

class _CheckStatusScreenState extends State<CheckStatusScreen>
    with TickerProviderStateMixin {
  // One-off entrance: icon pops in, then title, body, note and buttons rise.
  late final _intro = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..forward();

  // Soft rings that keep breathing out from the icon.
  late final _ripple = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  )..repeat();

  @override
  void dispose() {
    _intro.dispose();
    _ripple.dispose();
    super.dispose();
  }

  Widget _rise(double from, Widget child) {
    final a = CurvedAnimation(
      parent: _intro,
      curve: Interval(from, (from + 0.45).clamp(0, 1), curve: Curves.easeOutCubic),
    );
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(offset: Offset(0, 14 * (1 - a.value)), child: c),
      ),
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final w = widget;
    final c = context.lw;
    final ink2 = context.c(0x62566C);
    final purple = context.isDark
        ? const Color(0xFFE0B3F7)
        : const Color(0xFF65258A);
    final pop = CurvedAnimation(
      parent: _intro,
      curve: const Interval(0, 0.55, curve: Curves.easeOutBack),
    );

    final icon = SizedBox(
      width: 150,
      height: 150,
      child: Stack(
        alignment: Alignment.center,
        children: [
          AnimatedBuilder(
            animation: _ripple,
            builder: (_, _) => CustomPaint(
              size: const Size(150, 150),
              painter: _Rings(_ripple.value, purple),
            ),
          ),
          ScaleTransition(
            scale: pop,
            child: Container(
              width: 92,
              height: 92,
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(28),
                boxShadow: [
                  BoxShadow(
                    color: purple.withValues(alpha: 0.10),
                    blurRadius: 30,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              alignment: Alignment.center,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  if (w.busy) const _Spinner(),
                  LwSvg(w.icon, width: 44, height: 44, color: purple),
                ],
              ),
            ),
          ),
        ],
      ),
    );

    final stackButtons =
        MediaQuery.sizeOf(context).width < 360 ||
        MediaQuery.textScalerOf(context).scale(1) > 1.2;
    final hasButtons = w.secondary != null || w.primary != null;
    final buttons = stackButtons
        ? Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (w.primary != null)
                _Button(w.primary!, onTap: w.onPrimary, yellow: true),
              if (w.secondary != null && w.primary != null)
                const SizedBox(height: 10),
              if (w.secondary != null)
                _Button(w.secondary!, onTap: w.onSecondary),
            ],
          )
        : Row(
            children: [
              if (w.secondary != null)
                Expanded(child: _Button(w.secondary!, onTap: w.onSecondary)),
              if (w.secondary != null && w.primary != null)
                const SizedBox(width: 10),
              if (w.primary != null)
                Expanded(
                  child: _Button(w.primary!, onTap: w.onPrimary, yellow: true),
                ),
            ],
          );

    final page = Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 14, 24, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 30),
                child: Row(
                  children: [
                    if (w.onBack != null) ...[
                      Semantics(
                        button: true,
                        label: 'Back',
                        child: LwPressable(
                          onTap: w.onBack,
                          child: SizedBox(
                            width: 30,
                            height: 30,
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: LwSvg('help_back', width: 22, height: 22, color: c.ink),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                    ],
                    Expanded(
                      child: Text(
                        w.section,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: lwText(17, weight: FontWeight.w600, color: c.ink, height: 1.35),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 15),
              Container(height: 1, color: context.c(0xEBE2ED)),
              Expanded(
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        icon,
                        const SizedBox(height: 12),
                        _rise(
                          0.25,
                          Text(
                            w.title,
                            textAlign: TextAlign.center,
                            style: lwText(28, weight: FontWeight.w700, color: c.ink, height: 1.3),
                          ),
                        ),
                        const SizedBox(height: 12),
                        _rise(
                          0.35,
                          Text(
                            w.body,
                            textAlign: TextAlign.center,
                            style: lwText(16, color: ink2, height: 1.4),
                          ),
                        ),
                        if (w.note != null) ...[
                          const SizedBox(height: 24),
                          _rise(
                            0.45,
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
                              decoration: BoxDecoration(
                                color: c.surface,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Text(
                                w.note!,
                                textAlign: TextAlign.center,
                                style: lwText(15, color: ink2, height: 1.4),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              if (hasButtons) _rise(0.55, buttons),
            ],
          ),
        ),
      ),
    );
    if (w.onBack == null) return page;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) w.onBack!();
      },
      child: page,
    );
  }
}

/// Two rings that grow out from the icon and fade, one after the other.
class _Rings extends CustomPainter {
  _Rings(this.t, this.color);

  final double t;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final centre = size.center(Offset.zero);
    for (final shift in [0.0, 0.5]) {
      final p = (t + shift) % 1.0;
      final r = 46 + 29 * Curves.easeOut.transform(p);
      canvas.drawCircle(
        centre,
        r,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5
          ..color = color.withValues(alpha: 0.22 * (1 - p)),
      );
    }
  }

  @override
  bool shouldRepaint(_Rings old) => old.t != t || old.color != color;
}

class _Button extends StatelessWidget {
  const _Button(this.label, {required this.onTap, this.yellow = false});

  final String label;
  final VoidCallback? onTap;
  final bool yellow;

  @override
  Widget build(BuildContext context) => LwPressable(
    onTap: onTap,
    child: Container(
      constraints: const BoxConstraints(minHeight: 52),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: yellow ? LwColors.yellow : context.lw.surface,
        borderRadius: BorderRadius.circular(14),
        border: yellow ? null : Border.all(color: context.c(0xE4DCE8)),
      ),
      child: Text(
        label,
        textAlign: TextAlign.center,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: lwText(
          16,
          weight: FontWeight.w600,
          color: yellow ? LwColors.darkInkOnYellow : context.lw.ink,
          height: 1.35,
        ),
      ),
    ),
  );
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
      width: 72,
      height: 72,
      child: CircularProgressIndicator(
        strokeWidth: 2,
        value: 0.25,
        color: Color(0xFF8839B7),
      ),
    ),
  );
}
