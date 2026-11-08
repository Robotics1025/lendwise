import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';

const _slides = <(String, String, String)>[
  (
    'hero-bank',
    'Money when you need it',
    'Apply for a loan from your phone in a few simple steps.',
  ),
  (
    'step-assessment',
    'Straight to your Mobile Money',
    'Approved loans go to your MTN or Airtel number.',
  ),
  (
    'step-approval',
    'See every shilling first',
    "Know exactly what you'll repay before you apply.",
  ),
];

String _art(String name, BuildContext context) =>
    'assets/images/onboarding/$name${context.isDark ? '-dark' : ''}.svg';

/// The bank stays still while the man walks his wheelbarrow across it, legs swinging.
class _WalkingArt extends StatelessWidget {
  final Animation<double> loop;
  const _WalkingArt({required this.loop});

  static const _width = 645.0;
  static const _height = 421.0;
  static const _hip = Offset(447, 308);

  Widget _layer(BuildContext context, String name) =>
      SvgPicture.asset(_art('hero-bank-$name', context), fit: BoxFit.contain);

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final scale = math.min(box.maxWidth / _width, box.maxHeight / _height);
      final origin = (_hip - const Offset(_width / 2, _height / 2)) * scale;
      final pack = _layer(context, 'pack');
      final back = _layer(context, 'leg-back');
      final front = _layer(context, 'leg-front');
      final top = _layer(context, 'top');
      return Stack(
        fit: StackFit.expand,
        children: [
          _layer(context, 'bg'),
          AnimatedBuilder(
            animation: loop,
            builder: (_, _) {
              final t = loop.value;
              final swing = math.sin(t * 2 * math.pi * 5) * 0.13;
              return Opacity(
                opacity: (math.min(t, 1 - t) / 0.08).clamp(0.0, 1.0),
                child: Transform.translate(
                  offset: Offset((t * 95 - 70) * scale, 0),
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      pack,
                      Transform.rotate(
                        angle: swing,
                        origin: origin,
                        child: back,
                      ),
                      Transform.rotate(
                        angle: -swing,
                        origin: origin,
                        child: front,
                      ),
                      top,
                    ],
                  ),
                ),
              );
            },
          ),
        ],
      );
    },
  );
}

class GetStartedScreen extends StatefulWidget {
  const GetStartedScreen({super.key});

  @override
  State<GetStartedScreen> createState() => _GetStartedScreenState();
}

class _GetStartedScreenState extends State<GetStartedScreen>
    with SingleTickerProviderStateMixin {
  final _pages = PageController();
  late final _loop = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 4600),
  );
  Timer? _auto;
  int _page = 0;

  @override
  void initState() {
    super.initState();
    _scheduleNext();
  }

  /// Moves on by itself until the last slide; swiping restarts the wait.
  void _scheduleNext() {
    _auto?.cancel();
    if (_page >= _slides.length - 1) return;
    _auto = Timer(const Duration(milliseconds: 4600), () {
      if (!mounted || !_pages.hasClients) return;
      _pages.nextPage(
        duration: const Duration(milliseconds: 500),
        curve: Curves.easeInOutCubic,
      );
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _loop
        ..stop()
        ..value = 0.6;
    } else if (!_loop.isAnimating) {
      _loop.repeat();
    }
  }

  @override
  void dispose() {
    _auto?.cancel();
    _loop.dispose();
    _pages.dispose();
    super.dispose();
  }

  void _start() => context.go('/auth/login');

  void _next() {
    if (_page == _slides.length - 1) return _start();
    _pages.nextPage(
      duration: const Duration(milliseconds: 350),
      curve: Curves.easeOutCubic,
    );
  }

  Widget _dot(int index) => AnimatedContainer(
    duration: const Duration(milliseconds: 240),
    margin: const EdgeInsets.only(right: 7),
    width: index == _page ? 26 : 8,
    height: 8,
    decoration: BoxDecoration(
      color: index == _page ? context.lw.brandMint : context.lw.surfaceRaised,
      borderRadius: BorderRadius.circular(4),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final (_, title, body) = _slides[_page];
    return Scaffold(
      backgroundColor: context.isDark
          ? context.lw.surfaceRaised
          : Color.alphaBlend(
              context.lw.brandMint.withValues(alpha: 0.16),
              context.lw.surface,
            ),
      body: Column(
        children: [
          Expanded(
            child: SafeArea(
              bottom: false,
              child: Stack(
                children: [
                  PageView.builder(
                    controller: _pages,
                    itemCount: _slides.length,
                    onPageChanged: (page) {
                      setState(() => _page = page);
                      _scheduleNext();
                    },
                    itemBuilder: (_, index) => Padding(
                      padding: const EdgeInsets.fromLTRB(28, 44, 28, 16),
                      child: ExcludeSemantics(
                        child: index == 0
                            ? _WalkingArt(loop: _loop)
                            : SvgPicture.asset(
                                _art(_slides[index].$1, context),
                                fit: BoxFit.contain,
                              ),
                      ),
                    ),
                  ),
                  Positioned(
                    top: 4,
                    right: 8,
                    child: TextButton(
                      onPressed: _start,
                      child: Text(
                        'Skip',
                        style: TextStyle(
                          color: context.lw.brandNavy,
                          fontSize: 16,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          Container(
            width: double.infinity,
            decoration: BoxDecoration(
              color: context.lw.surface,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(28),
              ),
            ),
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(26, 34, 22, 22),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Appear(
                      key: ValueKey(_page),
                      child: Column(
                        children: [
                          Text(
                            title,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: context.lw.text,
                              fontSize: 27,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            body,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: context.lw.textMuted,
                              fontSize: 17,
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 34),
                    Row(
                      children: [
                        for (var i = 0; i < _slides.length; i++) _dot(i),
                        const Spacer(),
                        PressScale(
                          child: FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: context.lwPrimary,
                              foregroundColor: context.lwOnPrimary,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 34,
                                vertical: 16,
                              ),
                              textStyle: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            onPressed: _next,
                            child: Text(
                              _page == _slides.length - 1
                                  ? 'Get Started'
                                  : 'Next',
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
