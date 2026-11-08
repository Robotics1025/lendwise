import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';

class GetStartedScreen extends StatelessWidget {
  const GetStartedScreen({super.key});

  Widget _word(String text, Color color) => FittedBox(
    fit: BoxFit.scaleDown,
    child: Text(
      text,
      style: TextStyle(
        color: color,
        fontSize: 92,
        height: 1,
        fontWeight: FontWeight.w900,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final background = context.isDark
        ? context.lw.surface
        : Color.alphaBlend(
            context.lw.brandMint.withValues(alpha: 0.28),
            context.lw.surface,
          );
    return Scaffold(
      backgroundColor: background,
      body: Stack(
        children: [
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: MediaQuery.sizeOf(context).height * 0.42,
            child: ExcludeSemantics(
              child: ShaderMask(
                blendMode: BlendMode.dstIn,
                shaderCallback: (bounds) => const LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Colors.white, Colors.white, Colors.transparent],
                  stops: [0, 0.55, 1],
                ).createShader(bounds),
                child: Appear(
                  child: CustomPaint(
                    painter: _DiamondsPainter(
                      context.lw.brandMint.withValues(
                        alpha: context.isDark ? 0.14 : 0.35,
                      ),
                    ),
                    child: const SizedBox.expand(),
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) => SingleChildScrollView(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: IntrinsicHeight(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(22, 0, 22, 18),
                      child: Column(
                        children: [
                          const Spacer(flex: 3),
                          const LendwiseLogo(size: 56),
                          const SizedBox(height: 40),
                          Text(
                            'Loans to your Mobile Money',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: context.lw.text,
                              fontSize: 19,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 14),
                          Appear(
                            delay: 80,
                            child: _word('BORROW', context.lw.text),
                          ),
                          Appear(
                            delay: 180,
                            child: _word('MONEY', context.lw.text),
                          ),
                          Appear(
                            delay: 280,
                            child: _word('FAST', context.lw.brandGreenText),
                          ),
                          const SizedBox(height: 20),
                          Text(
                            'See every shilling before you apply.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: context.lw.text,
                              fontSize: 18,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const Spacer(flex: 2),
                          PrimaryButton(
                            label: 'REGISTER NOW',
                            onPressed: () => context.push('/auth/login'),
                          ),
                          const SizedBox(height: 8),
                          TextButton(
                            onPressed: () => context.push('/auth/login'),
                            child: Text(
                              'I already have an account',
                              style: TextStyle(
                                color: context.lw.text,
                                fontSize: 16,
                                decoration: TextDecoration.underline,
                              ),
                            ),
                          ),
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

class _DiamondsPainter extends CustomPainter {
  final Color color;
  const _DiamondsPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    const tile = 96.0;
    const gap = 16.0;
    const step = (tile + gap) * math.sqrt2 / 2;
    final paint = Paint()..color = color;
    canvas.clipRect(Offset.zero & size);
    for (var row = 0; row * step < size.height + step; row++) {
      for (var column = -1; column * step < size.width + step; column++) {
        if ((row + column).isOdd) continue;
        canvas.save();
        canvas.translate(column * step, row * step);
        canvas.rotate(math.pi / 4);
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            const Rect.fromLTWH(-tile / 2, -tile / 2, tile, tile),
            const Radius.circular(22),
          ),
          paint,
        );
        canvas.restore();
      }
    }
  }

  @override
  bool shouldRepaint(_DiamondsPainter oldDelegate) =>
      oldDelegate.color != color;
}
