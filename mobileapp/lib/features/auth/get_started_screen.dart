import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import 'onboarding_art.dart';

typedef _Art = CustomPainter Function(double t);

const _slides = <(_Art, String, String)>[
  (
    WheelbarrowScene.new,
    'Money when you need it',
    'Apply for a loan from your phone in a few simple steps.',
  ),
  (
    WalletScene.new,
    'Straight to your Mobile Money',
    'Approved loans go to your MTN or Airtel number.',
  ),
  (
    PhoneScene.new,
    'See every shilling first',
    "Know exactly what you'll repay before you apply.",
  ),
];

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
    duration: const Duration(milliseconds: 2600),
  );
  int _page = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _loop
        ..stop()
        ..value = 0.8;
    } else if (!_loop.isAnimating) {
      _loop.repeat();
    }
  }

  @override
  void dispose() {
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
      backgroundColor: context.lw.brandMint,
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
                    onPageChanged: (page) => setState(() => _page = page),
                    itemBuilder: (_, index) => Padding(
                      padding: const EdgeInsets.fromLTRB(28, 44, 28, 16),
                      child: ExcludeSemantics(
                        child: AnimatedBuilder(
                          animation: _loop,
                          builder: (_, _) => CustomPaint(
                            painter: _slides[index].$1(_loop.value),
                            child: const SizedBox.expand(),
                          ),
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
                              _page == _slides.length - 1 ? 'Start' : 'Next',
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
