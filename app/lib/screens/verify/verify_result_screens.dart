import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import 'id_details_screen.dart';

/// Figma's spring preset (overshoot about 7 %).
const _spring = Cubic(0.34, 1.36, 0.64, 1);

/// K8 "ID details verified" with the 2.6 s illustration timeline.
class IdVerifiedScreen extends StatefulWidget {
  const IdVerifiedScreen({super.key, required this.onContinue});

  final VoidCallback onContinue;

  @override
  State<IdVerifiedScreen> createState() => _IdVerifiedScreenState();
}

class _IdVerifiedScreenState extends State<IdVerifiedScreen>
    with SingleTickerProviderStateMixin {
  late final _t = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2600),
  )..forward();

  @override
  void dispose() {
    _t.dispose();
    super.dispose();
  }

  double _seg(double from, double to, [Curve curve = Curves.easeOut]) =>
      curve.transform(((_t.value - from) / (to - from)).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    Widget trim(String svg, double w, double h, double p) => ClipRect(
      child: Align(
        alignment: Alignment.centerLeft,
        widthFactor: p,
        child: LwSvg(svg, width: w, height: h),
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, box) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: box.maxHeight),
              child: IntrinsicHeight(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
                  child: Column(
                    children: [
                      SizedBox(height: box.maxHeight < 640 ? 40 : 128),
                      AnimatedBuilder(
                        animation: _t,
                        builder: (context, _) => SizedBox(
                          width: 160,
                          height: 160,
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              Positioned(
                                left: 18,
                                top: 18,
                                child: Opacity(
                                  opacity: _seg(0.019, 0.065),
                                  child: Transform.scale(
                                    scale: 0.6 + 0.4 * _seg(0.019, 0.212, _spring),
                                    child: LwSvg(
                                      'sent_blob',
                                      width: 124,
                                      height: 124,
                                      color: context.isDark
                                          ? const Color(0xFF2B2531)
                                          : null,
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 4.5,
                                top: 4.5,
                                child: Opacity(
                                  opacity: _seg(0.077, 0.192),
                                  child: Transform.rotate(
                                    angle: 1.309 * _seg(0.077, 1, Curves.linear),
                                    child: const LwSvg(
                                      'sent_ring',
                                      width: 151,
                                      height: 151,
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 28.5,
                                top: 46.5,
                                child: Opacity(
                                  opacity: _seg(0.096, 0.217),
                                  child: Transform.translate(
                                    offset: Offset(0, 22 * (1 - _seg(0.096, 0.269))),
                                    child: LwSvg(
                                      'sent_card',
                                      width: 91,
                                      height: 61,
                                      color: context.isDark ? c.ink : null,
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 41,
                                top: 60,
                                child: Opacity(
                                  opacity: _seg(0.192, 0.238),
                                  child: Transform.scale(
                                    scale: 0.5 + 0.5 * _seg(0.192, 0.346, _spring),
                                    child: const LwSvg(
                                      'sent_photo',
                                      width: 22,
                                      height: 28,
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 70,
                                top: 64,
                                child: trim('sent_line1', 38, 4, _seg(0.231, 0.308)),
                              ),
                              Positioned(
                                left: 70,
                                top: 76,
                                child: trim('sent_line2', 32, 4, _seg(0.269, 0.346)),
                              ),
                              Positioned(
                                left: 70,
                                top: 88,
                                child: trim('sent_line3', 22, 4, _seg(0.308, 0.377)),
                              ),
                              Positioned(
                                left: 94.5,
                                top: 84.5,
                                child: Opacity(
                                  opacity: _seg(0.365, 0.412),
                                  child: Transform.scale(
                                    scale: 0.2 + 0.8 * _seg(0.365, 0.538, _spring),
                                    child: const LwSvg(
                                      'sent_shield',
                                      width: 39,
                                      height: 45,
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 104,
                                top: 100,
                                child: trim('sent_check', 20, 15, _seg(0.423, 0.531)),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 18),
                      Text(
                        'ID details verified',
                        textAlign: TextAlign.center,
                        style: lwText(
                          26,
                          weight: FontWeight.w700,
                          color: c.ink,
                          height: 1.3,
                        ),
                      ),
                      const SizedBox(height: 18),
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 320),
                        child: Text(
                          'Your ID details matched. Answer a few questions to finish setting up your borrowing profile.',
                          textAlign: TextAlign.center,
                          style: lwText(16, color: purple, height: 1.3),
                        ),
                      ),
                      const Spacer(),
                      const SizedBox(height: 16),
                      LwButton(
                        label: 'Continue to questions',
                        height: 56,
                        fontSize: 17,
                        onPressed: widget.onContinue,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// IS1 "We could not verify your details" and IS3 "Upload failed".
class IdProblemScreen extends StatelessWidget {
  const IdProblemScreen({
    super.key,
    required this.icon,
    required this.badge,
    required this.title,
    required this.body,
    required this.primary,
    required this.onPrimary,
    required this.onBack,
    required this.onHelp,
    this.checks = const [],
    this.secondary,
    this.onSecondary,
  });

  final String icon;
  final Color badge;
  final String title;
  final String body;
  final List<(String, String)> checks;
  final String primary;
  final VoidCallback onPrimary;
  final String? secondary;
  final VoidCallback? onSecondary;
  final VoidCallback onBack;
  final VoidCallback onHelp;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _ProblemHeader(onBack: onBack, onHelp: onHelp),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 85, 24, 0),
                child: Column(
                  children: [
                    Container(
                      width: 112,
                      height: 112,
                      decoration: BoxDecoration(
                        color: badge.withValues(alpha: 0.12),
                        shape: BoxShape.circle,
                      ),
                      alignment: Alignment.center,
                      child: Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(
                          color: badge,
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: LwSvg(icon, width: 34, height: 34),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      title,
                      textAlign: TextAlign.center,
                      style: lwText(
                        26,
                        weight: FontWeight.w700,
                        color: c.ink,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      body,
                      textAlign: TextAlign.center,
                      style: lwText(16, color: purple, height: 1.35),
                    ),
                    if (checks.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 16,
                        ),
                        decoration: BoxDecoration(
                          color: context.c(0xF5F7F5),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Column(
                          children: [
                            for (final (i, (k, v)) in checks.indexed) ...[
                              if (i > 0) const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      k,
                                      style: lwText(
                                        15,
                                        color: purple,
                                        height: 1.35,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Text(
                                    v,
                                    style: lwText(
                                      15,
                                      weight: FontWeight.w600,
                                      color: c.ink,
                                      height: 1.35,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 12, 24, 8),
              child: Column(
                children: [
                  LwButton(
                    label: primary,
                    height: 58,
                    fontSize: 17,
                    onPressed: onPrimary,
                  ),
                  if (secondary != null) ...[
                    const SizedBox(height: 12),
                    LwButton(
                      label: secondary!,
                      kind: LwButtonKind.outline,
                      height: 58,
                      radius: 29,
                      fontSize: 17,
                      onPressed: onSecondary,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProblemHeader extends StatelessWidget {
  const _ProblemHeader({required this.onBack, required this.onHelp});

  final VoidCallback onBack;
  final VoidCallback onHelp;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 52,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: Row(
        children: [
          LwBackArrow(onTap: onBack, color: context.lw.inkStrong),
          const Spacer(),
          GestureDetector(
            onTap: onHelp,
            child: Text(
              'Help',
              style: lwText(
                17,
                weight: FontWeight.w700,
                color: context.isDark
                    ? const Color(0xFFDCB0F4)
                    : const Color(0xFF7832A1),
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

/// True when the gender letter in the NIN ("CF…" female, "CM…" male)
/// disagrees with the chosen gender.
bool genderClashesWithNin(String nin, Gender? gender) {
  final n = nin.replaceAll(' ', '').toUpperCase();
  if (n.length < 2 || gender == null) return false;
  final letter = n[1];
  if (letter == 'F') return gender != Gender.female;
  if (letter == 'M') return gender != Gender.male;
  return false;
}

/// IS2 "Check your gender".
class GenderCheckScreen extends StatefulWidget {
  const GenderCheckScreen({
    super.key,
    required this.details,
    required this.onBack,
    required this.onHelp,
    required this.onSave,
  });

  final IdDetails details;
  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onSave;

  @override
  State<GenderCheckScreen> createState() => _GenderCheckScreenState();
}

class _GenderCheckScreenState extends State<GenderCheckScreen> {
  IdDetails get d => widget.details;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final border = context.c(0xE4E9E6);
    final clash = genderClashesWithNin(d.nin, d.gender);
    const red = Color(0xFFE5484D);
    Widget label(String t) => Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Text(
        t,
        style: lwText(14, weight: FontWeight.w600, color: c.ink, height: 1.35),
      ),
    );
    Widget option(Gender g, String text) {
      final on = d.gender == g;
      final bad = on && clash;
      return Expanded(
        child: LwPressable(
          onTap: () => setState(() => d.gender = g),
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: bad
                  ? red.withValues(alpha: 0.08)
                  : on
                  ? context.c(0xF0E6F5)
                  : context.c(0xF5F7F5),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: bad
                    ? red
                    : on
                    ? const Color(0xFF7832A1)
                    : border,
                width: bad || on ? 2 : 1.5,
              ),
            ),
            alignment: Alignment.center,
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: lwText(
                16,
                weight: FontWeight.w600,
                color: c.ink,
                height: 1.35,
              ),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _ProblemHeader(onBack: widget.onBack, onHelp: widget.onHelp),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
                children: [
                  Text(
                    'Check your gender',
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 11),
                  Text(
                    'Your gender and NIN do not match. The letter after “C” in your NIN shows it: F for female, M for male.',
                    style: lwText(15, color: purple, height: 1.35),
                  ),
                  const SizedBox(height: 22),
                  label('NIN'),
                  Container(
                    constraints: const BoxConstraints(minHeight: 52),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: border, width: 1.5),
                    ),
                    alignment: Alignment.centerLeft,
                    child: Text(
                      maskNin(d.nin),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: lwText(
                        16,
                        weight: FontWeight.w500,
                        color: c.ink,
                        height: 1.35,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  label('Gender'),
                  Row(
                    children: [
                      option(Gender.female, 'Female'),
                      const SizedBox(width: 10),
                      option(Gender.male, 'Male'),
                    ],
                  ),
                  if (clash) ...[
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        const LwSvg('is_alert', width: 18, height: 18),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Your gender and NIN do not match.',
                            style: lwText(
                              14,
                              weight: FontWeight.w600,
                              color: red,
                              height: 1.35,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 12, 24, 8),
              child: LwButton(
                label: 'Save and continue',
                height: 58,
                fontSize: 17,
                onPressed: clash ? null : widget.onSave,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "CF96014 •••• 2KA" from a 14-character NIN.
String maskNin(String nin) {
  final n = nin.replaceAll(' ', '').toUpperCase();
  if (n.length < 10) return n;
  return '${n.substring(0, 7)} •••• ${n.substring(n.length - 3)}';
}

/// IS4 "Leave account setup?". Returns true when the borrower leaves.
Future<bool> showLeaveSetupSheet(BuildContext context) async {
  final c = context.lw;
  final left = await showModalBottomSheet<bool>(
    context: lwNavigatorKey.currentContext ?? context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: 520),
    backgroundColor: c.sheet,
    barrierColor: c.shade,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) => SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 12, 24, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 5,
              decoration: BoxDecoration(
                color: ctx.c(0xE4E9E6),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
            const SizedBox(height: 14),
            Container(
              width: 56,
              height: 56,
              decoration: const BoxDecoration(
                color: Color(0x1FE89B16),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: const LwSvg('is_warn', width: 26, height: 26),
            ),
            const SizedBox(height: 14),
            Text(
              'Leave account setup?',
              textAlign: TextAlign.center,
              style: lwText(
                22,
                weight: FontWeight.w700,
                color: ctx.lw.ink,
                height: 1.35,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Photos you sent are kept, but details you typed here will be lost.',
              textAlign: TextAlign.center,
              style: lwText(
                15,
                color: ctx.isDark
                    ? const Color(0xFFDCB0F4)
                    : const Color(0xFF7832A1),
                height: 1.35,
              ),
            ),
            const SizedBox(height: 14),
            LwPressable(
              onTap: () => Navigator.of(ctx).pop(false),
              child: Container(
                constraints: const BoxConstraints(minHeight: 58),
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFF7832A1),
                  borderRadius: BorderRadius.circular(29),
                ),
                alignment: Alignment.center,
                child: Text(
                  'Keep going',
                  textAlign: TextAlign.center,
                  style: lwText(
                    17,
                    weight: FontWeight.w700,
                    color: Colors.white,
                    height: 1.35,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            LwButton(
              label: 'Leave',
              kind: LwButtonKind.outline,
              height: 58,
              radius: 29,
              fontSize: 17,
              onPressed: () => Navigator.of(ctx).pop(true),
            ),
          ],
        ),
      ),
    ),
  );
  return left ?? false;
}
