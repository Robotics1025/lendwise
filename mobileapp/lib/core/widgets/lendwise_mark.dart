import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'lendwise_ui.dart';
import 'lendwise_mark_points.dart';

/// Brand colours of the mark, taken from the logo files in `assets/brand/`.
const markNavy = Color(0xFF1A2E44);
const markGreen = Color(0xFF22D172);

/// The mark's colour for the current theme: navy on light, green on dark.
Color markColorOf(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? markGreen : markNavy;

// Tight bounds of the mark inside its 1024 canvas.
const _left = 167.0, _top = 160.0, _width = 685.0, _height = 703.0;

ui.Path _markPath() {
  final path = ui.Path()..moveTo(lendwiseMarkPoints[0], lendwiseMarkPoints[1]);
  for (var i = 2; i < lendwiseMarkPoints.length; i += 2) {
    path.lineTo(lendwiseMarkPoints[i], lendwiseMarkPoints[i + 1]);
  }
  return path..close();
}

final ui.Path _path = _markPath();

/// The LendWise mark on its own, `size` logical pixels tall.
class LendwiseMark extends StatelessWidget {
  final double size;
  final Color? color;
  const LendwiseMark({super.key, this.size = 44, this.color});

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'LendWise',
    image: true,
    excludeSemantics: true,
    child: CustomPaint(
      size: Size(size * _width / _height, size),
      painter: MarkPainter(color: color ?? markColorOf(context)),
    ),
  );
}

/// Paints the mark. The animated splash drives [trace], [fill] and [shine];
/// the defaults paint the finished mark.
class MarkPainter extends CustomPainter {
  final Color color;

  /// How much of the outline is drawn, 0 to 1.
  final double trace;

  /// Opacity of the filled mark, 0 to 1.
  final double fill;

  /// Position of the light sweep across the mark, 0 to 1; negative hides it.
  final double shine;

  const MarkPainter({
    required this.color,
    this.trace = 1,
    this.fill = 1,
    this.shine = -1,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.height / _height;
    canvas
      ..save()
      ..scale(scale)
      ..translate(-_left, -_top);

    if (fill > 0) {
      canvas.drawPath(
        _path,
        Paint()..color = color.withValues(alpha: color.a * fill.clamp(0, 1)),
      );
    }

    if (trace > 0 && trace < 1) {
      final stroke = Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 14
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      for (final metric in _path.computeMetrics()) {
        canvas.drawPath(metric.extractPath(0, metric.length * trace), stroke);
      }
    }

    if (shine >= 0 && shine <= 1 && fill > 0) {
      canvas.save();
      canvas.clipPath(_path);
      final x = _left - _width * 0.4 + (_width * 1.8) * shine;
      final band = Rect.fromLTWH(x - 120, _top - 40, 240, _height + 80);
      canvas.drawRect(
        band,
        Paint()
          ..shader = ui.Gradient.linear(
            band.centerLeft,
            band.centerRight,
            [
              Colors.white.withValues(alpha: 0),
              Colors.white.withValues(alpha: 0.45),
              Colors.white.withValues(alpha: 0),
            ],
            [0, 0.5, 1],
          ),
      );
      canvas.restore();
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(MarkPainter old) =>
      old.color != color ||
      old.trace != trace ||
      old.fill != fill ||
      old.shine != shine;
}

/// The wordmark "LendWise" in the brand's two tones.
class LendwiseWordmark extends StatelessWidget {
  final double fontSize;
  const LendwiseWordmark({super.key, this.fontSize = 22});

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final style = TextStyle(
      fontSize: fontSize,
      fontWeight: FontWeight.w700,
      letterSpacing: fontSize * 0.02,
      height: 1.1,
    );
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: 'Lend',
            style: style.copyWith(color: lw.text),
          ),
          TextSpan(
            text: 'Wise',
            style: style.copyWith(color: lw.brandMint),
          ),
        ],
      ),
    );
  }
}
