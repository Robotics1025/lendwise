import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/core/widgets/lendwise_mark_points.dart';
import 'package:lendwise_mobile/core/widgets/lendwise_ui.dart';

void main() {
  test('the mark outline comes from the logo file as x, y pairs', () {
    expect(lendwiseMarkPoints.length, 400);
    expect(lendwiseMarkPoints.length.isEven, isTrue);
  });

  for (final brightness in Brightness.values) {
    testWidgets('logo shows the mark and wordmark in $brightness mode', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: brightness),
          home: const Scaffold(body: Center(child: LendwiseLogo(size: 60))),
        ),
      );
      final mark = tester
          .widgetList<CustomPaint>(find.byType(CustomPaint))
          .map((paint) => paint.painter)
          .whereType<MarkPainter>()
          .single;
      expect(mark.color, brightness == Brightness.dark ? markGreen : markNavy);
      expect(find.bySemanticsLabel('LendWise'), findsOneWidget);
    });
  }
}
