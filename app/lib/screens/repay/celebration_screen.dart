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
    this.totalLevels = 6,
    this.onBorrow,
  });

  final int paid;
  final int left;
  final bool loanClosed;
  final int levelBefore;
  final int levelAfter;

  /// Total levels in the live published policy.
  final int totalLevels;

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
                                  totalLevels: widget.totalLevels,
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

/// The level card: the bar fills, then transitions into a gaming-style level-up
/// badge with glowing shimmer ring, star burst, and rolling limit counter.
class _LevelCard extends StatelessWidget {
  const _LevelCard({
    required this.progress,
    required this.burst,
    required this.levelBefore,
    required this.levelAfter,
    required this.limitAfter,
    required this.totalLevels,
  });

  final Animation<double> progress;
  final Animation<double> burst;
  final int levelBefore;
  final int levelAfter;
  final int limitAfter;
  final int totalLevels;

  @override
  Widget build(BuildContext context) {
    final up = levelAfter > levelBefore;
    final segments = math.max(totalLevels, levelAfter).clamp(1, 12);
    return AnimatedBuilder(
      animation: Listenable.merge([progress, burst]),
      builder: (context, _) {
        final fill = Curves.easeInOutCubic.transform(progress.value);
        final done = progress.value >= 1;
        final pop = up ? Curves.elasticOut.transform(burst.value.clamp(0.0, 0.65) / 0.65) : 1.0;
        final glow = up && done ? (0.45 + 0.55 * math.sin(burst.value * math.pi).clamp(0.0, 1.0)) : 0.0;
        final borderColor = up && done
            ? Color.lerp(const Color(0xFFFFDA72), const Color(0xFFE0B3F7), burst.value * 0.5)!
            : Colors.white.withValues(alpha: 0.14);
        return Container(
          width: double.infinity,
          padding: const EdgeInsets.all(2.2),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            gradient: up && done
                ? SweepGradient(
                    transform: GradientRotation(burst.value * math.pi * 2),
                    colors: const [
                      Color(0xFFFFDA72),
                      Color(0xFFB85EE6),
                      Color(0xFFFFF0A8),
                      Color(0xFF9135C7),
                      Color(0xFFFFDA72),
                    ],
                  )
                : null,
            border: up && done ? null : Border.all(color: borderColor, width: 1.2),
            boxShadow: up && done
                ? [
                    BoxShadow(
                      color: const Color(0xFFFFDA72).withValues(alpha: 0.35 * glow + 0.14),
                      blurRadius: 22,
                      spreadRadius: 1,
                    ),
                    BoxShadow(
                      color: const Color(0xFF9135C7).withValues(alpha: 0.4),
                      blurRadius: 26,
                      offset: const Offset(0, 10),
                    ),
                  ]
                : null,
          ),
          child: Container(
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
                      child: Row(
                        children: [
                          if (up && done) ...[
                            const LwSvg('st_spark', width: 16, height: 16, color: LwColors.yellow),
                            const SizedBox(width: 6),
                          ],
                          Flexible(
                            child: Text(
                              up && done ? 'LEVEL UP!' : 'Your level',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: lwText(
                                up && done ? 15 : 14,
                                weight: FontWeight.w800,
                                color: up && done ? LwColors.yellow : const Color(0xFFF2DDFD),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Stack(
                      alignment: Alignment.center,
                      clipBehavior: Clip.none,
                      children: [
                        if (up && done && burst.value > 0 && burst.value < 1)
                          Positioned.fill(
                            child: IgnorePointer(
                              child: CustomPaint(
                                painter: _StarBurstPainter(burst.value, maxRadius: 42, count: 10),
                              ),
                            ),
                          ),
                        Transform.scale(
                          scale: done && up ? 0.72 + 0.28 * pop : 1,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(
                              gradient: up && done
                                  ? const LinearGradient(
                                      colors: [Color(0xFFFFE48A), Color(0xFFFFCA52)],
                                    )
                                  : null,
                              color: up && done ? null : LwColors.yellow,
                              borderRadius: BorderRadius.circular(14),
                              boxShadow: up && done
                                  ? [
                                      BoxShadow(
                                        color: LwColors.yellow.withValues(alpha: 0.45),
                                        blurRadius: 12,
                                      ),
                                    ]
                                  : null,
                            ),
                            child: Text(
                              up && done
                                  ? 'Level $levelBefore  →  Level $levelAfter'
                                  : 'Level $levelBefore',
                              style: lwText(
                                13,
                                weight: FontWeight.w800,
                                color: LwColors.darkInkOnYellow,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    for (var i = 1; i <= segments; i++) ...[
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
                                : i <= levelAfter && up
                                    ? fill
                                    : 0,
                            child: Container(
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(
                                  colors: [Color(0xFFFFE48A), Color(0xFFFFCA52)],
                                ),
                                borderRadius: BorderRadius.circular(4),
                              ),
                            ),
                          ),
                        ),
                      ),
                      if (i < segments) const SizedBox(width: 5),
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
                  child: up && done
                      ? Column(
                          key: ValueKey('up-$levelAfter-$limitAfter'),
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'New borrowing limit unlocked',
                              style: lwText(
                                12,
                                weight: FontWeight.w600,
                                color: const Color(0xFFF2DDFD),
                              ),
                            ),
                            const SizedBox(height: 3),
                            TweenAnimationBuilder<double>(
                              tween: Tween(begin: 0, end: limitAfter.toDouble()),
                              duration: const Duration(milliseconds: 950),
                              curve: Curves.easeOutCubic,
                              builder: (_, v, _) => Text(
                                'UGX ${ugx(v.round())}',
                                style: lwText(
                                  24,
                                  weight: FontWeight.w800,
                                  color: LwColors.yellow,
                                  height: 1.2,
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'You moved from Level $levelBefore to Level $levelAfter.',
                              style: lwText(14, weight: FontWeight.w500, color: Colors.white, height: 1.35),
                            ),
                          ],
                        )
                      : Text(
                          up
                              ? 'Moving you up…'
                              : 'Repaid on time. Keep it up to reach Level ${levelBefore + 1}.',
                          key: ValueKey('wait-$levelBefore-$done'),
                          style: lwText(15, weight: FontWeight.w500, color: Colors.white, height: 1.35),
                        ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Reusable gaming-style Level-Up celebration modal with confetti, rotating
/// gold/purple shimmer ring, star burst, and rolling UGX borrowing limit counter.
Future<void> showLevelUpPopup(
  BuildContext context, {
  required int levelBefore,
  required int levelAfter,
  required int limitAfter,
  required int totalLevels,
  VoidCallback? onSeeLevel,
}) {
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Dismiss level up celebration',
    barrierColor: const Color(0xB8140C1C),
    transitionDuration: const Duration(milliseconds: 320),
    pageBuilder: (ctx, _, _) => _LevelUpPopupDialog(
      levelBefore: levelBefore,
      levelAfter: levelAfter,
      limitAfter: limitAfter,
      totalLevels: totalLevels,
      onSeeLevel: onSeeLevel,
    ),
    transitionBuilder: (_, anim, _, child) {
      final scale = CurvedAnimation(parent: anim, curve: Curves.easeOutBack);
      return FadeTransition(
        opacity: anim,
        child: ScaleTransition(
          scale: Tween<double>(begin: 0.82, end: 1).animate(scale),
          child: child,
        ),
      );
    },
  );
}

class _LevelUpPopupDialog extends StatefulWidget {
  const _LevelUpPopupDialog({
    required this.levelBefore,
    required this.levelAfter,
    required this.limitAfter,
    required this.totalLevels,
    this.onSeeLevel,
  });

  final int levelBefore;
  final int levelAfter;
  final int limitAfter;
  final int totalLevels;
  final VoidCallback? onSeeLevel;

  @override
  State<_LevelUpPopupDialog> createState() => _LevelUpPopupDialogState();
}

class _LevelUpPopupDialogState extends State<_LevelUpPopupDialog>
    with TickerProviderStateMixin {
  late final _confetti = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  )..forward();
  late final _burst = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  )..forward();

  @override
  void dispose() {
    _confetti.dispose();
    _burst.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final segments = math.max(widget.totalLevels, widget.levelAfter).clamp(1, 12);
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: AnimatedBuilder(
                animation: _confetti,
                builder: (_, _) => CustomPaint(
                  painter: _Confetti([(_confetti.value, 3)]),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 20),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 340),
                  child: AnimatedBuilder(
                    animation: _burst,
                    builder: (context, child) {
                      final t = _burst.value;
                      final pulse = math.sin(t * math.pi).clamp(0.0, 1.0);
                      return Container(
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(30),
                          gradient: SweepGradient(
                            transform: GradientRotation(t * math.pi * 2),
                            colors: const [
                              Color(0xFFFFDA72),
                              Color(0xFFB85EE6),
                              Color(0xFFFFF2B2),
                              Color(0xFF9135C7),
                              Color(0xFFFFDA72),
                            ],
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFFFFDA72).withValues(alpha: 0.25 + 0.3 * pulse),
                              blurRadius: 28,
                              spreadRadius: 2,
                            ),
                            BoxShadow(
                              color: const Color(0xFF6A1F96).withValues(alpha: 0.5),
                              blurRadius: 36,
                              offset: const Offset(0, 14),
                            ),
                          ],
                        ),
                        child: child,
                      );
                    },
                    child: Container(
                      padding: const EdgeInsets.fromLTRB(22, 26, 22, 22),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(27),
                        gradient: const LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [Color(0xFF8E36C7), Color(0xFF4B146D)],
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          SizedBox(
                            width: 112,
                            height: 112,
                            child: AnimatedBuilder(
                              animation: _burst,
                              builder: (_, child) => Stack(
                                alignment: Alignment.center,
                                children: [
                                  CustomPaint(
                                    size: const Size(112, 112),
                                    painter: _StarBurstPainter(_burst.value, maxRadius: 56, count: 12),
                                  ),
                                  Transform.rotate(
                                    angle: _burst.value * math.pi * 2,
                                    child: Container(
                                      width: 82,
                                      height: 82,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        gradient: const SweepGradient(
                                          colors: [
                                            Color(0xFFFFDA72),
                                            Color(0x00FFDA72),
                                            Color(0xFFE0B3F7),
                                            Color(0xFFFFDA72),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                  child!,
                                ],
                              ),
                              child: Container(
                                width: 72,
                                height: 72,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  gradient: LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: [Color(0xFFFFEA9E), Color(0xFFFFC847)],
                                  ),
                                ),
                                alignment: Alignment.center,
                                child: const LwSvg('lvl_star_on', width: 38, height: 38),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const LwSvg('st_spark', width: 14, height: 14, color: LwColors.yellow),
                                const SizedBox(width: 5),
                                Text(
                                  'LEVEL UP!',
                                  style: lwText(
                                    13,
                                    weight: FontWeight.w800,
                                    color: LwColors.yellow,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                            decoration: BoxDecoration(
                              gradient: const LinearGradient(
                                colors: [Color(0xFFFFE48A), Color(0xFFFFCA52)],
                              ),
                              borderRadius: BorderRadius.circular(18),
                              boxShadow: [
                                BoxShadow(
                                  color: LwColors.yellow.withValues(alpha: 0.35),
                                  blurRadius: 14,
                                ),
                              ],
                            ),
                            child: Text(
                              'Level ${widget.levelBefore}  →  Level ${widget.levelAfter}',
                              style: lwText(
                                18,
                                weight: FontWeight.w800,
                                color: LwColors.darkInkOnYellow,
                              ),
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            'New borrowing limit',
                            style: lwText(
                              13,
                              weight: FontWeight.w500,
                              color: const Color(0xFFF2DDFD),
                            ),
                          ),
                          const SizedBox(height: 4),
                          TweenAnimationBuilder<double>(
                            tween: Tween(begin: 0, end: widget.limitAfter.toDouble()),
                            duration: const Duration(milliseconds: 1100),
                            curve: Curves.easeOutCubic,
                            builder: (_, v, _) => FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                'UGX ${ugx(v.round())}',
                                style: lwText(
                                  32,
                                  weight: FontWeight.w800,
                                  color: Colors.white,
                                  height: 1.15,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Row(
                            children: [
                              for (var i = 1; i <= segments; i++) ...[
                                Expanded(
                                  child: Container(
                                    height: 7,
                                    decoration: BoxDecoration(
                                      color: Colors.white.withValues(alpha: 0.2),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    alignment: Alignment.centerLeft,
                                    child: FractionallySizedBox(
                                      widthFactor: i <= widget.levelAfter ? 1 : 0,
                                      child: Container(
                                        decoration: BoxDecoration(
                                          color: LwColors.yellow,
                                          borderRadius: BorderRadius.circular(4),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                if (i < segments) const SizedBox(width: 4),
                              ],
                            ],
                          ),
                          const SizedBox(height: 22),
                          LwPressable(
                            onTap: () => Navigator.of(context).pop(),
                            child: Container(
                              width: double.infinity,
                              constraints: const BoxConstraints(minHeight: 48),
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: LwColors.yellow,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Text(
                                'Awesome!',
                                style: lwText(
                                  16,
                                  weight: FontWeight.w700,
                                  color: LwColors.darkInkOnYellow,
                                ),
                              ),
                            ),
                          ),
                          if (widget.onSeeLevel != null) ...[
                            const SizedBox(height: 10),
                            LwPressable(
                              onTap: () {
                                Navigator.of(context).pop();
                                widget.onSeeLevel!();
                              },
                              child: Container(
                                width: double.infinity,
                                constraints: const BoxConstraints(minHeight: 44),
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.24),
                                  ),
                                ),
                                child: Text(
                                  'View my level',
                                  style: lwText(
                                    14,
                                    weight: FontWeight.w600,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Radiating star/spark burst used behind level-up badges.
class _StarBurstPainter extends CustomPainter {
  _StarBurstPainter(this.t, {this.maxRadius = 48, this.count = 10});

  final double t;
  final double maxRadius;
  final int count;

  @override
  void paint(Canvas canvas, Size size) {
    if (t <= 0 || t >= 1) return;
    final center = size.center(Offset.zero);
    final eased = Curves.easeOutCubic.transform(t);
    final alpha = (1 - t).clamp(0.0, 1.0);
    for (var i = 0; i < count; i++) {
      final angle = (2 * math.pi * i) / count - math.pi / 2;
      final r = (i.isEven ? maxRadius : maxRadius * 0.78) * eased;
      final p = center + Offset(math.cos(angle) * r, math.sin(angle) * r);
      final paint = Paint()
        ..color = (i.isEven ? const Color(0xFFFFDA72) : const Color(0xFFE0B3F7))
            .withValues(alpha: alpha);
      final rad = (i.isEven ? 4.2 : 3.0) * (1 - t * 0.45);
      canvas.drawCircle(p, rad, paint);
    }
  }

  @override
  bool shouldRepaint(_StarBurstPainter old) => old.t != t;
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
