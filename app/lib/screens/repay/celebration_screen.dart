import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

/// After a repayment: a tick that pops in with confetti, what was paid, and when the loan is
/// closed, the level card filling up and moving to the next level.
class PaymentCelebrationScreen extends StatefulWidget {
  const PaymentCelebrationScreen({
    super.key,
    required this.paid,
    required this.left,
    required this.loanClosed,
    required this.levelBefore,
    required this.levelAfter,
    required this.limitAfter,
    required this.onDone,
    this.onBorrow,
  });

  final int paid;
  final int left;
  final bool loanClosed;
  final int levelBefore;
  final int levelAfter;

  /// The borrowing limit now, after the payment.
  final int limitAfter;
  final VoidCallback onDone;
  final VoidCallback? onBorrow;

  @override
  State<PaymentCelebrationScreen> createState() => _PaymentCelebrationScreenState();
}

class _PaymentCelebrationScreenState extends State<PaymentCelebrationScreen>
    with TickerProviderStateMixin {
  late final _intro = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))
    ..forward();
  late final _confetti = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600))
    ..forward();
  late final _level = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800));
  late final _burst = AnimationController(vsync: this, duration: const Duration(milliseconds: 2200));

  bool get _levelUp => widget.levelAfter > widget.levelBefore;

  @override
  void initState() {
    super.initState();
    if (widget.loanClosed) {
      Future<void>.delayed(const Duration(milliseconds: 900), () {
        if (!mounted) return;
        _level.forward().whenComplete(() {
          if (mounted && _levelUp) _burst.forward();
        });
      });
    }
  }

  @override
  void dispose() {
    _intro.dispose();
    _confetti.dispose();
    _level.dispose();
    _burst.dispose();
    super.dispose();
  }

  Animation<double> _step(double from, double to, [Curve curve = Curves.easeOutCubic]) =>
      CurvedAnimation(parent: _intro, curve: Interval(from, to, curve: curve));

  Widget _rise(double from, Widget child) {
    final a = _step(from, (from + 0.4).clamp(0, 1));
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(offset: Offset(0, 18 * (1 - a.value)), child: c),
      ),
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final soft = c.inkSoft;
    final title = widget.loanClosed ? 'Loan repaid in full' : 'Payment successful';
    final body = widget.loanClosed
        ? 'You paid UGX ${ugx(widget.paid)} and cleared your loan. Well done!'
        : 'UGX ${ugx(widget.paid)} received. UGX ${ugx(widget.left)} left to repay.';
    return Scaffold(
      backgroundColor: c.page,
      body: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: AnimatedBuilder(
                animation: Listenable.merge([_confetti, _burst]),
                builder: (_, _) => CustomPaint(
                  painter: _Confetti([
                    (_confetti.value, 0),
                    if (_burst.value > 0) (_burst.value, 1),
                  ]),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 16),
              child: Column(
                children: [
                  Expanded(
                    child: Center(
                      child: SingleChildScrollView(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ScaleTransition(
                              scale: _step(0, 0.5, Curves.elasticOut),
                              child: const _Tick(),
                            ),
                            const SizedBox(height: 26),
                            _rise(
                              0.3,
                              Text(
                                title,
                                textAlign: TextAlign.center,
                                style: lwText(28, weight: FontWeight.w700, color: c.ink, height: 1.25),
                              ),
                            ),
                            const SizedBox(height: 10),
                            _rise(
                              0.4,
                              Text(
                                body,
                                textAlign: TextAlign.center,
                                style: lwText(16, color: soft, height: 1.4),
                              ),
                            ),
                            const SizedBox(height: 22),
                            _rise(
                              0.5,
                              _AmountChip(amount: widget.paid),
                            ),
                            if (widget.loanClosed) ...[
                              const SizedBox(height: 26),
                              _rise(
                                0.6,
                                _LevelCard(
                                  progress: _level,
                                  burst: _burst,
                                  levelBefore: widget.levelBefore,
                                  levelAfter: widget.levelAfter,
                                  limitAfter: widget.limitAfter,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                  _rise(
                    0.7,
                    Row(
                      children: [
                        if (widget.onBorrow != null) ...[
                          Expanded(
                            child: _Button('Borrow again', onTap: widget.onBorrow!),
                          ),
                          const SizedBox(width: 10),
                        ],
                        Expanded(child: _Button('Back to Home', onTap: widget.onDone, yellow: true)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Tick extends StatelessWidget {
  const _Tick();

  @override
  Widget build(BuildContext context) => Container(
        width: 112,
        height: 112,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF9B45D0), Color(0xFF6A1F96)],
          ),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF8433B8).withValues(alpha: 0.35),
              blurRadius: 30,
              offset: const Offset(0, 12),
            ),
          ],
        ),
        alignment: Alignment.center,
        child: const LwSvg('check_white_26', width: 50, height: 50),
      );
}

class _AmountChip extends StatelessWidget {
  const _AmountChip({required this.amount});

  final int amount;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: amount.toDouble()),
        duration: const Duration(milliseconds: 900),
        curve: Curves.easeOutCubic,
        builder: (_, v, _) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
          decoration: BoxDecoration(
            color: context.lw.lavender,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Text(
            'UGX ${ugx(v.round())} paid',
            style: lwText(18,
                weight: FontWeight.w700,
                color: context.isDark ? const Color(0xFFE0B3F7) : const Color(0xFF65258A)),
          ),
        ),
      );
}

/// The level card: the bar fills, then the level number flips to the next one.
class _LevelCard extends StatelessWidget {
  const _LevelCard({
    required this.progress,
    required this.burst,
    required this.levelBefore,
    required this.levelAfter,
    required this.limitAfter,
  });

  final Animation<double> progress;
  final Animation<double> burst;
  final int levelBefore;
  final int levelAfter;
  final int limitAfter;

  @override
  Widget build(BuildContext context) {
    final up = levelAfter > levelBefore;
    return AnimatedBuilder(
      animation: Listenable.merge([progress, burst]),
      builder: (context, _) {
        final fill = Curves.easeInOutCubic.transform(progress.value);
        final done = progress.value >= 1;
        final shown = done && up ? levelAfter : levelBefore;
        final pop = up ? Curves.elasticOut.transform(burst.value.clamp(0, 0.6) / 0.6) : 1.0;
        return Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF8E36C7), Color(0xFF5E1C86)],
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      up && done ? 'Level up!' : 'Your level',
                      style: lwText(14, weight: FontWeight.w600, color: const Color(0xFFF2DDFD)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Transform.scale(
                    scale: done && up ? 0.6 + 0.4 * pop : 1,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                      decoration: BoxDecoration(
                        color: LwColors.yellow,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(
                        'Level $shown',
                        style: lwText(14, weight: FontWeight.w700, color: LwColors.darkInkOnYellow),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  for (var i = 1; i <= 6; i++) ...[
                    Expanded(
                      child: Container(
                        height: 8,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.18),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        alignment: Alignment.centerLeft,
                        child: FractionallySizedBox(
                          widthFactor: i <= levelBefore
                              ? 1
                              : i == levelBefore + 1 && up
                                  ? fill
                                  : 0,
                          child: Container(
                            decoration: BoxDecoration(
                              color: LwColors.yellow,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (i < 6) const SizedBox(width: 5),
                  ],
                ],
              ),
              const SizedBox(height: 14),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 350),
                layoutBuilder: (current, previous) => Stack(
                  alignment: Alignment.topLeft,
                  children: [...previous, ?current],
                ),
                child: Text(
                  up && done
                      ? 'You moved from Level $levelBefore to Level $levelAfter. You can now borrow up to UGX ${ugx(limitAfter)}.'
                      : up
                          ? 'Moving you up…'
                          : 'Repaid on time. Keep it up to reach Level ${levelBefore + 1}.',
                  key: ValueKey('$shown$done'),
                  style: lwText(15, weight: FontWeight.w500, color: Colors.white, height: 1.35),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _Button extends StatelessWidget {
  const _Button(this.label, {required this.onTap, this.yellow = false});

  final String label;
  final VoidCallback onTap;
  final bool yellow;

  @override
  Widget build(BuildContext context) => LwPressable(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: yellow ? LwColors.yellow : context.lw.surface,
            borderRadius: BorderRadius.circular(14),
            border: yellow ? null : Border.all(color: context.c(0xE4DCE8)),
          ),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: lwText(16,
                weight: FontWeight.w600, color: yellow ? LwColors.darkInkOnYellow : context.lw.ink),
          ),
        ),
      );
}

/// Confetti bursts: each entry is (progress 0..1, seed). Pieces fly up from the centre top,
/// then fall with a little sway and spin, fading out at the end.
class _Confetti extends CustomPainter {
  _Confetti(this.bursts);

  final List<(double, int)> bursts;

  static const _colors = [
    Color(0xFF8E36C7),
    Color(0xFFFFD66B),
    Color(0xFFE0B3F7),
    Color(0xFF2BB673),
    Color(0xFFFF7A59),
  ];

  @override
  void paint(Canvas canvas, Size size) {
    for (final (t, seed) in bursts) {
      if (t <= 0 || t >= 1) continue;
      final rnd = math.Random(seed * 997 + 7);
      final origin = Offset(size.width / 2, size.height * (seed == 0 ? 0.28 : 0.62));
      for (var i = 0; i < 90; i++) {
        final angle = -math.pi / 2 + (rnd.nextDouble() - 0.5) * math.pi * 1.4;
        final speed = size.height * (0.35 + rnd.nextDouble() * 0.45);
        final spin = rnd.nextDouble() * 12 - 6;
        final sway = rnd.nextDouble() * 2 * math.pi;
        final color = _colors[rnd.nextInt(_colors.length)];
        final w = 5 + rnd.nextDouble() * 6;
        final h = w * (0.4 + rnd.nextDouble() * 0.5);
        final dx = math.cos(angle) * speed * t + math.sin(sway + t * 8) * 10;
        final dy = math.sin(angle) * speed * t + size.height * 0.9 * t * t;
        final p = origin + Offset(dx, dy);
        final paint = Paint()..color = color.withValues(alpha: (1 - t).clamp(0, 1) * 0.95);
        canvas.save();
        canvas.translate(p.dx, p.dy);
        canvas.rotate(spin * t * math.pi);
        canvas.drawRRect(
          RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: w, height: h),
              const Radius.circular(1.5)),
          paint,
        );
        canvas.restore();
      }
    }
  }

  @override
  bool shouldRepaint(_Confetti old) => true;
}
