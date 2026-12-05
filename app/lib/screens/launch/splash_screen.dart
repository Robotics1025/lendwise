import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// SP1 → SP2 → SP3 from the Figma prototype.
///
/// SP1 waits 180 ms, then smart-animates to SP2 over 420 ms (ease in). SP2
/// waits 400 ms and smart-animates to SP3 over 420 ms. SP3 waits 720 ms and
/// dissolves to the next screen, which [onDone] opens.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  static const _total = 180 + 420 + 400 + 420 + 720;
  late final AnimationController _c =
      AnimationController(
          vsync: this,
          duration: const Duration(milliseconds: _total),
        )
        ..forward().whenComplete(() {
          if (mounted) widget.onDone();
        });

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  /// Progress through one smart-animate step that starts at [startMs].
  double _step(double ms, int startMs) =>
      Curves.easeIn.transform(((ms - startMs) / 420).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final dark = context.isDark;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: c.splash,
        body: AnimatedBuilder(
          animation: _c,
          builder: (context, _) {
            final ms = _c.value * _total;
            final a = _step(ms, 180); // SP1 → SP2
            final b = _step(ms, 1000); // SP2 → SP3
            double k(double sp1, double sp2, double sp3) =>
                b > 0 ? lerpDouble(sp2, sp3, b)! : lerpDouble(sp1, sp2, a)!;

            // Frame coordinates are 390 × 844; the logo group stays centred.
            final markW = k(44, 91, 80);
            final markH = markW * 1.02628;
            final markTop = k(349, 318, 328) - 422;
            final wordTop = k(449, 449, 427) - 422;
            final wordOpacity = b;
            final barOpacity = a;
            final fill = k(20, 54, 92);
            final fillColor = b > 0
                ? Color.lerp(LwColors.coral, LwColors.launchYellow, b)!
                : Color.lerp(LwColors.purple, LwColors.coral, a)!;
            final markOpacity = lerpDouble(0.35, 1, a)!;

            return Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned(
                  top: lerpDouble(-184, -160, a),
                  right: lerpDouble(-189, -160, a),
                  child: const LwSvg(
                    'splash_purple_corner',
                    width: 294,
                    height: 294,
                  ),
                ),
                Positioned(
                  bottom: lerpDouble(-228, -194, a),
                  left: lerpDouble(-199, -167, a),
                  child: const LwSvg(
                    'splash_yellow_corner',
                    width: 384,
                    height: 384,
                  ),
                ),
                Center(
                  child: SizedBox(
                    width: 390,
                    height: 0,
                    child: Stack(
                      clipBehavior: Clip.none,
                      alignment: Alignment.topCenter,
                      children: [
                        Positioned(
                          top: markTop,
                          child: Opacity(
                            opacity: markOpacity,
                            child: LwSvg(
                              dark ? 'mark_dark' : 'mark_light',
                              width: markW,
                              height: markH,
                            ),
                          ),
                        ),
                        Positioned(
                          top: wordTop,
                          child: Opacity(
                            opacity: wordOpacity,
                            child: Text(
                              'LendWise',
                              style: lwText(
                                36,
                                weight: FontWeight.w700,
                                color: c.ink,
                              ),
                            ),
                          ),
                        ),
                        Positioned(
                          top: 497 - 422,
                          child: Opacity(
                            opacity: barOpacity,
                            child: _LaunchProgress(
                              fill: fill,
                              dot: k(18, 54, 90),
                              color: fillColor,
                              track: c.progressTrack,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _LaunchProgress extends StatelessWidget {
  const _LaunchProgress({
    required this.fill,
    required this.dot,
    required this.color,
    required this.track,
  });

  final double fill;
  final double dot;
  final Color color;
  final Color track;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(2),
    child: SizedBox(
      width: 92,
      height: 4,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Container(
            decoration: BoxDecoration(
              color: track,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Container(
            width: fill,
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Positioned(
            left: dot,
            top: -2,
            child: Container(
              width: 8,
              height: 8,
              decoration: const BoxDecoration(
                color: LwColors.coral,
                shape: BoxShape.circle,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
