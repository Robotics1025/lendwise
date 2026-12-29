import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// OB4b "Creating your account": the loading artwork with the turning ring
/// and the three pulsing dots. [work] runs while it shows; [onDone] follows
/// with a 250 ms dissolve, as in the prototype.
class CreatingAccountScreen extends StatefulWidget {
  const CreatingAccountScreen({
    super.key,
    required this.work,
    required this.onDone,
    required this.onError,
    this.title = 'Creating your account',
    this.body = 'This will only take a moment.',
    this.titleSize = 26,
  });

  final String title;
  final String body;
  final double titleSize;

  final Future<void> Function() work;
  final VoidCallback onDone;
  final ValueChanged<Object> onError;

  @override
  State<CreatingAccountScreen> createState() => _CreatingAccountScreenState();
}

class _CreatingAccountScreenState extends State<CreatingAccountScreen>
    with SingleTickerProviderStateMixin {
  late final _spin = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat();

  @override
  void initState() {
    super.initState();
    _run();
  }

  Future<void> _run() async {
    try {
      await Future.wait([
        widget.work(),
        Future<void>.delayed(const Duration(milliseconds: 900)),
      ]);
      if (mounted) widget.onDone();
    } catch (e) {
      if (mounted) widget.onError(e);
    }
  }

  @override
  void dispose() {
    _spin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, box) => SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: box.maxHeight),
              child: IntrinsicHeight(
                child: SizedBox(
                  width: double.infinity,
                  child: Column(
                    children: [
                      const Spacer(flex: 220),
                      Container(
                        width: 126,
                        height: 110,
                        decoration: BoxDecoration(
                          color: c.loadingCard,
                          borderRadius: BorderRadius.circular(32),
                        ),
                        child: AnimatedBuilder(
                          animation: _spin,
                          builder: (context, _) => Stack(
                            children: [
                              Positioned(
                                left: 22,
                                top: 6,
                                child: Transform.rotate(
                                  angle: _spin.value * 2 * math.pi,
                                  child: const LwSvg(
                                    'loading_ring',
                                    width: 82,
                                    height: 82,
                                  ),
                                ),
                              ),
                              const Positioned(
                                left: 49,
                                top: 35,
                                child: LwSvg('loading_mark', width: 28, height: 28),
                              ),
                              for (final (i, color) in [
                                LwColors.purple,
                                LwColors.yellowDot,
                                LwColors.coralDot,
                              ].indexed)
                                Positioned(
                                  left: 42.0 + 18 * i,
                                  top: 94,
                                  child: Opacity(
                                    opacity:
                                        0.45 +
                                        0.55 *
                                            (0.5 +
                                                0.5 *
                                                    math.sin(
                                                      (_spin.value - i / 3) * 2 * math.pi,
                                                    )),
                                    child: Container(
                                      width: 6,
                                      height: 6,
                                      decoration: BoxDecoration(
                                        color: color,
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 9),
                      Text(
                        widget.title,
                        textAlign: TextAlign.center,
                        style: lwText(
                          widget.titleSize,
                          weight: FontWeight.w700,
                          color: c.ink,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 11),
                        child: Text(
                          widget.body,
                          textAlign: TextAlign.center,
                          style: lwText(15, color: c.inkSoft, height: 1.3),
                        ),
                      ),
                      const Spacer(flex: 400),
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

/// OB5 "Account created". Continue opens the P1 permissions sheet.
class AccountCreatedScreen extends StatelessWidget {
  const AccountCreatedScreen({super.key, required this.onContinue});

  final VoidCallback onContinue;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            children: [
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) => SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: box.maxHeight),
                      child: IntrinsicHeight(
                        child: Column(
                          children: [
                            const Spacer(flex: 177),
                            TweenAnimationBuilder<double>(
                              tween: Tween(begin: 0.6, end: 1),
                              duration: const Duration(milliseconds: 420),
                              curve: Curves.easeOutBack,
                              builder: (_, s, child) =>
                                  Transform.scale(scale: s, child: child),
                              child: Container(
                                width: 84,
                                height: 84,
                                decoration: BoxDecoration(
                                  color: c.lavender,
                                  shape: BoxShape.circle,
                                ),
                                alignment: Alignment.center,
                                child: LwSvg(
                                  'icon_check_44',
                                  width: 44,
                                  height: 44,
                                  color: context.isDark
                                      ? const Color(0xFFDCB0F4)
                                      : const Color(0xFF612785),
                                ),
                              ),
                            ),
                            const SizedBox(height: 24),
                            Text(
                              'Account created',
                              textAlign: TextAlign.center,
                              style: lwText(26, weight: FontWeight.w700, color: c.ink),
                            ),
                            const SizedBox(height: 18),
                            Text(
                              'You’re ready to get started with LendWise.',
                              textAlign: TextAlign.center,
                              style: lwText(15, color: c.inkSoft),
                            ),
                            const Spacer(flex: 322),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              LwButton(label: 'Continue', height: 53, onPressed: onContinue),
            ],
          ),
        ),
      ),
    );
  }
}

/// The P1 permissions sheet. Returns true for "Allow and continue".
Future<bool?> showPermissionsSheet(BuildContext context) =>
    showLwSheet<bool>(context, (ctx) {
      final c = ctx.lw;
      Widget item(String title, String body) => Padding(
        padding: const EdgeInsets.only(bottom: 13),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: lwText(15, weight: FontWeight.w700, color: c.ink),
            ),
            const SizedBox(height: 6),
            Text(body, style: lwText(13, color: c.inkSoft)),
          ],
        ),
      );
      return SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 17, 22, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Set up permissions',
              style: lwText(22, weight: FontWeight.w700, color: c.ink),
            ),
            const SizedBox(height: 6),
            Text(
              'You can change these in your phone settings.',
              style: lwText(13, color: c.inkSoft),
            ),
            const SizedBox(height: 26),
            item(
              'Notifications',
              'Get decisions, payout updates and payment reminders.',
            ),
            item(
              'Approximate location',
              'Check whether LendWise is available in your area.',
            ),
            const SizedBox(height: 7),
            LwButton(
              label: 'Allow and continue',
              height: 48,
              onPressed: () => Navigator.of(ctx).pop(true),
            ),
            const SizedBox(height: 7),
            LwButton(
              label: 'Not now',
              kind: LwButtonKind.sheetSecondary,
              height: 36,
              onPressed: () => Navigator.of(ctx).pop(false),
            ),
          ],
        ),
      );
    });

/// AC3 "App locked · unlock".
class AppLockedScreen extends StatefulWidget {
  const AppLockedScreen({
    super.key,
    required this.firstName,
    required this.avatar,
    required this.onFingerprint,
    required this.onUsePin,
  });

  final String firstName;
  final ImageProvider? avatar;
  final VoidCallback onFingerprint;
  final VoidCallback onUsePin;

  @override
  State<AppLockedScreen> createState() => _AppLockedScreenState();
}

class _AppLockedScreenState extends State<AppLockedScreen> {
  @override
  void initState() {
    super.initState();
    // The phone's fingerprint prompt opens by itself, as banking apps do.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onFingerprint();
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final firstName = widget.firstName;
    final avatar = widget.avatar;
    final onFingerprint = widget.onFingerprint;
    final onUsePin = widget.onUsePin;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: c.lockBg,
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight),
                child: IntrinsicHeight(
                  child: SizedBox(
                    width: double.infinity,
                    child: Column(
                      children: [
                        const Spacer(flex: 136),
                        CircleAvatar(
                          radius: 42,
                          backgroundColor: c.lockSubtitle.withValues(alpha: 0.25),
                          backgroundImage: avatar,
                          child: avatar == null
                              ? LwSvg('nav_account', width: 36, height: 36, color: c.lockSubtitle)
                              : null,
                        ),
                        const SizedBox(height: 22),
                        Text(
                          firstName.isEmpty ? 'Welcome back' : 'Welcome back, $firstName',
                          textAlign: _centerIfWrapped(
                            context,
                            firstName.isEmpty ? 'Welcome back' : 'Welcome back, $firstName',
                            lwText(
                              24,
                              weight: FontWeight.w700,
                              color: Colors.white,
                              height: 1.35,
                            ),
                            box.maxWidth - 48,
                          ),
                          style: lwText(
                            24,
                            weight: FontWeight.w700,
                            color: Colors.white,
                            height: 1.35,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Touch the sensor to unlock LendWise',
                          textAlign: _centerIfWrapped(
                            context,
                            'Touch the sensor to unlock LendWise',
                            lwText(15, color: c.lockSubtitle, height: 1.35),
                            box.maxWidth - 48,
                          ),
                          style: lwText(15, color: c.lockSubtitle, height: 1.35),
                        ),
                        const Spacer(flex: 116),
                        Semantics(
                          button: true,
                          label: 'Unlock with fingerprint',
                          child: LwPressable(
                            onTap: onFingerprint,
                            child: Container(
                              width: 96,
                              height: 96,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.1),
                                shape: BoxShape.circle,
                                border: Border.all(color: c.lockRing, width: 2),
                              ),
                              alignment: Alignment.center,
                              child: LwSvg(
                                'icon_fingerprint',
                                width: 46,
                                height: 46,
                                color: const Color(0xFFDCB0F4),
                              ),
                            ),
                          ),
                        ),
                        const Spacer(flex: 134),
                        TextButton(
                          onPressed: onUsePin,
                          child: Text(
                            'Use PIN instead',
                            textAlign: _centerIfWrapped(
                              context,
                              'Use PIN instead',
                              lwText(
                                16,
                                weight: FontWeight.w700,
                                color: Colors.white,
                                height: 1.35,
                              ),
                              box.maxWidth - 72,
                            ),
                            style: lwText(
                              16,
                              weight: FontWeight.w700,
                              color: Colors.white,
                              height: 1.35,
                            ),
                          ),
                        ),
                        const Spacer(flex: 76),
                      ],
                    ),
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

/// Centers multi-line wrapped copy without shifting single-line golden baselines.
TextAlign? _centerIfWrapped(
  BuildContext context,
  String text,
  TextStyle style,
  double maxWidth,
) {
  final tp = TextPainter(
    text: TextSpan(text: text, style: style),
    textDirection: Directionality.of(context),
    textScaler: MediaQuery.textScalerOf(context),
    maxLines: 1,
  )..layout(maxWidth: maxWidth < 0 ? 0 : maxWidth);
  return tp.didExceedMaxLines ? TextAlign.center : null;
}
