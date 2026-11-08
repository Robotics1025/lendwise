import 'dart:math' as math;

import 'package:flutter/material.dart';

const _ink = Color(0xFF07213C);
const _white = Colors.white;
const _coin = Color(0xFFFFFFFF);

Paint _line([double width = 4]) => Paint()
  ..color = _ink
  ..style = PaintingStyle.stroke
  ..strokeWidth = width
  ..strokeCap = StrokeCap.round
  ..strokeJoin = StrokeJoin.round;

Paint _fill(Color color) => Paint()..color = color;

void _coinAt(Canvas canvas, Offset centre, double radius) {
  canvas
    ..drawCircle(centre, radius, _fill(_coin))
    ..drawCircle(centre, radius, _line(3))
    ..drawCircle(centre, radius * 0.55, _line(2));
}

void _spark(Canvas canvas, Offset at, double size) {
  final paint = _line(3);
  canvas
    ..drawLine(at.translate(-size, 0), at.translate(size, 0), paint)
    ..drawLine(at.translate(0, -size), at.translate(0, size), paint);
}

/// All three scenes share a 300 x 280 drawing space and loop on [t], from 0 to 1.
abstract class _Scene extends CustomPainter {
  final double t;
  const _Scene(this.t);

  void draw(Canvas canvas);

  @override
  void paint(Canvas canvas, Size size) {
    final scale = math.min(size.width / 300, size.height / 280);
    canvas
      ..translate(
        (size.width - 300 * scale) / 2,
        (size.height - 280 * scale) / 2,
      )
      ..scale(scale);
    draw(canvas);
  }

  @override
  bool shouldRepaint(_Scene oldDelegate) => oldDelegate.t != t;
}

class WheelbarrowScene extends _Scene {
  const WheelbarrowScene(super.t);

  @override
  void draw(Canvas canvas) {
    final stride = math.sin(t * 2 * math.pi);
    final bob = math.sin(t * 4 * math.pi).abs() * 4;

    // Ground, sliding backwards.
    final road = _line(3);
    for (var i = 0; i < 6; i++) {
      final x = (i * 60 - t * 60) % 330 - 15;
      canvas.drawLine(Offset(x, 256), Offset(x + 32, 256), road);
    }

    canvas.save();
    canvas.translate(0, -bob);

    // Wheelbarrow.
    const wheel = Offset(232, 226);
    canvas
      ..drawCircle(wheel, 24, _fill(_white))
      ..drawCircle(wheel, 24, _line());
    for (var i = 0; i < 3; i++) {
      final angle = t * 4 * math.pi + i * math.pi / 3;
      final spoke = Offset(math.cos(angle) * 24, math.sin(angle) * 24);
      canvas.drawLine(wheel - spoke, wheel + spoke, _line(2.5));
    }
    final tray = Path()
      ..moveTo(126, 142)
      ..lineTo(258, 142)
      ..lineTo(226, 202)
      ..lineTo(150, 202)
      ..close();
    canvas
      ..drawLine(const Offset(150, 202), const Offset(232, 226), _line())
      ..drawLine(const Offset(160, 202), const Offset(150, 248), _line());

    // Coins heaped in the tray, jiggling with each step.
    for (final (x, y, r, phase) in const [
      (150.0, 134.0, 18.0, 0.0),
      (186.0, 128.0, 21.0, 1.1),
      (224.0, 134.0, 18.0, 2.3),
      (168.0, 106.0, 17.0, 3.1),
      (206.0, 104.0, 18.0, 4.2),
      (188.0, 84.0, 15.0, 5.3),
    ]) {
      _coinAt(
        canvas,
        Offset(x, y - math.sin(t * 4 * math.pi + phase).abs() * 3),
        r,
      );
    }
    canvas
      ..drawPath(tray, _fill(_white))
      ..drawPath(tray, _line())
      ..drawLine(const Offset(126, 142), const Offset(66, 124), _line(5));

    // Person, leaning into the push.
    const hip = Offset(50, 176);
    final frontFoot = Offset(84 + stride * 26, 252);
    final backFoot = Offset(40 - stride * 26, 252);
    final legs = _line(9);
    canvas
      ..drawLine(hip, Offset(66 + stride * 12, 216), legs)
      ..drawLine(Offset(66 + stride * 12, 216), frontFoot, legs)
      ..drawLine(hip, Offset(44 - stride * 10, 216), legs)
      ..drawLine(Offset(44 - stride * 10, 216), backFoot, legs);
    final body = Path()
      ..moveTo(34, 106)
      ..quadraticBezierTo(62, 92, 72, 110)
      ..lineTo(70, 182)
      ..lineTo(32, 180)
      ..close();
    canvas
      ..drawPath(body, _fill(_white))
      ..drawPath(body, _line())
      ..drawLine(const Offset(58, 118), const Offset(70, 126), _line(7));
    const head = Offset(64, 74);
    final cap = Path()
      ..moveTo(44, 66)
      ..quadraticBezierTo(62, 40, 84, 62)
      ..lineTo(100, 66)
      ..lineTo(44, 66);
    canvas
      ..drawCircle(head, 21, _fill(_white))
      ..drawCircle(head, 21, _line())
      ..drawPath(cap, _fill(_ink))
      ..drawCircle(const Offset(72, 76), 2.6, _fill(_ink));
    canvas.restore();
  }
}

class WalletScene extends _Scene {
  const WalletScene(super.t);

  @override
  void draw(Canvas canvas) {
    // Coins fall in turn and disappear behind the wallet.
    for (var i = 0; i < 4; i++) {
      final progress = (t + i / 4) % 1;
      final x = 106.0 + i * 30;
      final y = -20 + progress * 170;
      canvas.save();
      canvas.translate(x, y);
      canvas.rotate(progress * math.pi);
      _coinAt(canvas, Offset.zero, 19);
      canvas.restore();
    }
    final pulse = 1 + math.sin(t * 2 * math.pi) * 0.02;
    canvas.save();
    canvas.translate(150, 190);
    canvas.scale(pulse);
    canvas.translate(-150, -190);
    final wallet = RRect.fromRectAndRadius(
      const Rect.fromLTWH(46, 122, 208, 132),
      const Radius.circular(20),
    );
    final clasp = RRect.fromRectAndRadius(
      const Rect.fromLTWH(196, 168, 72, 44),
      const Radius.circular(14),
    );
    canvas
      ..drawRRect(wallet, _fill(_white))
      ..drawRRect(wallet, _line(5))
      ..drawLine(const Offset(66, 148), const Offset(234, 148), _line(3))
      ..drawRRect(clasp, _fill(_ink))
      ..drawCircle(const Offset(220, 190), 7, _fill(_white));
    canvas.restore();
    final twinkle = 6 + math.sin(t * 4 * math.pi) * 3;
    _spark(canvas, const Offset(36, 92), twinkle);
    _spark(canvas, const Offset(268, 76), twinkle + 2);
  }
}

class PhoneScene extends _Scene {
  const PhoneScene(super.t);

  @override
  void draw(Canvas canvas) {
    final phone = RRect.fromRectAndRadius(
      const Rect.fromLTWH(84, 18, 132, 244),
      const Radius.circular(24),
    );
    canvas
      ..drawRRect(phone, _fill(_white))
      ..drawRRect(phone, _line(5))
      ..drawLine(const Offset(132, 38), const Offset(168, 38), _line(5));

    // Each row of the cost breakdown writes itself in, then a tick lands.
    for (var i = 0; i < 4; i++) {
      final grown = ((t * 1.6 - i * 0.18).clamp(0.0, 1.0)).toDouble();
      final y = 74.0 + i * 32;
      if (grown == 0) continue;
      final paint = _line(i == 3 ? 7 : 5);
      canvas.drawLine(Offset(106, y), Offset(106 + 54 * grown, y), paint);
      canvas.drawLine(Offset(194 - 22 * grown, y), Offset(194, y), paint);
    }
    final land = ((t - 0.62) / 0.2).clamp(0.0, 1.0).toDouble();
    if (land > 0) {
      final size = Curves.elasticOut.transform(land);
      const centre = Offset(150, 216);
      canvas
        ..drawCircle(centre, 24 * size, _fill(_ink))
        ..drawPath(
          Path()
            ..moveTo(centre.dx - 11 * size, centre.dy)
            ..lineTo(centre.dx - 3 * size, centre.dy + 9 * size)
            ..lineTo(centre.dx + 13 * size, centre.dy - 9 * size),
          _line(4)..color = _white,
        );
    }
    final float = math.sin(t * 2 * math.pi) * 8;
    _coinAt(canvas, Offset(46, 96 + float), 24);
    _coinAt(canvas, Offset(256, 168 - float), 20);
    _spark(canvas, const Offset(258, 66), 8);
  }
}
