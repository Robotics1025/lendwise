import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/core/widgets/lendwise_ui.dart';

import 'support/fake_backend.dart';

void main() {
  testWidgets('every bottom sheet has an X that closes it', (tester) async {
    await tester.pumpWidget(
      themed(
        Builder(
          builder: (context) => TextButton(
            onPressed: () => showBlurSheet<void>(
              context,
              builder: (_) => const Padding(
                padding: EdgeInsets.all(22),
                child: Text('Sheet body'),
              ),
            ),
            child: const Text('open'),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text('Sheet body'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('sheet-close')));
    await tester.pumpAndSettle();
    expect(find.text('Sheet body'), findsNothing);
  });
}
