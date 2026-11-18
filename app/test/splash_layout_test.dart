import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/ui/design/brand.dart';
import 'package:lendwise_mobile/ui/design/theme.dart';
import 'package:lendwise_mobile/ui/start/splash_page.dart';

import 'support/fake_backend.dart';

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('the logo and the name sit in the middle of the screen', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2280);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final state = FakeBackend().state();
    await tester.pumpWidget(
      MaterialApp(
        theme: lendwiseTheme(),
        home: SplashPage(appState: state),
      ),
    );
    await tester.pump(const Duration(milliseconds: 1400));
    final width = tester.view.physicalSize.width / tester.view.devicePixelRatio;
    final mark = tester.getRect(find.byType(LwMark));
    final name = tester.getRect(find.text('LendWise'));
    expect(mark.center.dx, closeTo(width / 2, 1));
    expect(name.center.dx, closeTo(width / 2, 1));
    // Let the 1.5 s minimum splash time finish before the test ends.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 2));
  });
}
