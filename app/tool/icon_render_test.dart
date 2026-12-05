// Renders the launcher icon layers from the Figma mark.
// Run: flutter test tool/icon_render_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';

const bg = Color(0xFF35154C);
const yellow = Color(0xFFFFDA72);

Future<void> render(WidgetTester t, Widget w, double size, String path) async {
  final key = GlobalKey();
  t.view.physicalSize = Size(size, size);
  t.view.devicePixelRatio = 1;
  await t.pumpWidget(Directionality(
    textDirection: TextDirection.ltr,
    child: Center(
        child: RepaintBoundary(
            key: key, child: SizedBox(width: size, height: size, child: w))),
  ));
  await t.runAsync(() async {
    await Future<void>.delayed(const Duration(milliseconds: 200));
  });
  await t.pump();
  final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  await t.runAsync(() async {
    final image = await boundary.toImage();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    File(path)
      ..createSync(recursive: true)
      ..writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}

Widget mark(double size, Color color) => Center(
      child: SvgPicture.asset('assets/figma/mark_light.svg',
          width: size,
          height: size * 1.02628,
          colorFilter: ColorFilter.mode(color, BlendMode.srcIn)),
    );

void main() {
  testWidgets('launcher icons', (t) async {
    const res = 'android/app/src/main/res';
    const densities = {'mdpi': 1.0, 'hdpi': 1.5, 'xhdpi': 2.0, 'xxhdpi': 3.0, 'xxxhdpi': 4.0};
    for (final e in densities.entries) {
      final fg = 108 * e.value;
      // Adaptive layers: 108 dp canvas, mark 53 dp wide (46 of 94 in Figma).
      await render(t, mark(fg * 46 / 94, yellow), fg,
          '$res/drawable-${e.key}/ic_launcher_foreground.png');
      await render(t, mark(fg * 46 / 94, Colors.white), fg,
          '$res/drawable-${e.key}/ic_launcher_monochrome.png');
      // Legacy icon: 48 dp purple rounded square.
      final legacy = 48 * e.value;
      await render(
          t,
          Container(
            decoration: BoxDecoration(
                color: bg, borderRadius: BorderRadius.circular(legacy * 0.22)),
            child: mark(legacy * 0.56, yellow),
          ),
          legacy,
          '$res/mipmap-${e.key}/ic_launcher.png');
      // Notification icon: 24 dp white mark.
      await render(t, mark(24 * e.value * 0.9, Colors.white), 24 * e.value,
          '$res/drawable-${e.key}/ic_stat_lendwise.png');
    }
    // Store icon.
    await render(
        t,
        Container(color: bg, child: mark(512 * 0.5, yellow)),
        512,
        'assets/brand/app_icon_512.png');
  });
}
