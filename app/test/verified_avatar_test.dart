import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/design/lw_widgets.dart';
import 'package:lendwise_mobile/screens/account/account_screens.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/home/home_screen.dart';

Widget _wrap(Widget child, {Brightness brightness = Brightness.light}) => MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: lwTheme(brightness),
      home: Scaffold(body: Center(child: child)),
    );

Finder _verifiedSemantics() =>
    find.byWidgetPredicate((w) => w is Semantics && w.properties.label == 'Verified profile');

void main() {
  for (final brightness in Brightness.values) {
    testWidgets('LwPersonAvatar renders golden verified badge and label (${brightness.name})', (t) async {
      await t.pumpWidget(
        _wrap(
          const Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              LwPersonAvatar(name: 'Specimen Demo', size: 38, verified: true),
              SizedBox(height: 24),
              LwPersonAvatar(
                name: 'Specimen Demo',
                size: 96,
                verified: true,
                showVerifiedLabel: true,
              ),
            ],
          ),
          brightness: brightness,
        ),
      );
      await t.pumpAndSettle();

      expect(_verifiedSemantics(), findsNWidgets(2));
      expect(find.text('Verified'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('HomeScreen shows verified avatar badge only when verified is true', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    await t.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: lwTheme(Brightness.light),
        home: const HomeScreen(view: HomeStates.ready, name: 'Specimen Demo', verified: false),
      ),
    );
    await t.pumpAndSettle();
    expect(_verifiedSemantics(), findsNothing);

    await t.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: lwTheme(Brightness.light),
        home: const HomeScreen(view: HomeStates.ready, name: 'Specimen Demo', verified: true),
      ),
    );
    await t.pumpAndSettle();
    expect(_verifiedSemantics(), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('PersonalDetailsScreen renders golden Verified pill when verified', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);

    await t.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: lwTheme(Brightness.light),
        home: PersonalDetailsScreen(
          fullName: 'Specimen Demo',
          dateOfBirth: '1 January 1995',
          nin: 'CM95001 •••• EST',
          phone: '0701 648 706',
          email: '',
          verified: true,
          onBack: () {},
          onChangePhoto: () {},
        ),
      ),
    );
    await t.pumpAndSettle();

    expect(_verifiedSemantics(), findsOneWidget);
    expect(find.text('Verified'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
