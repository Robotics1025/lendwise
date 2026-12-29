import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/main.dart';

/// Walks the sign-up prototype path: splash → phone → code → PIN →
/// creating account → account created → permissions → Home.
void main() {
  setUpAll(() async {
    final font = FontLoader('DM Sans')
      ..addFont(Future.value(
          ByteData.sublistView(File('assets/fonts/DMSans.ttf').readAsBytesSync())));
    await font.load();
  });

  testWidgets('sign up reaches Home', (t) async {
    // Android's location permission answers "while in use" (index 2).
    for (final name in ['flutter.baseflow.com/geolocator', 'flutter.baseflow.com/geolocator_android']) {
      t.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        MethodChannel(name),
        (call) async => 2,
      );
    }
    t.view.physicalSize = const Size(1170, 2532);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(LendWiseApp(flow: AuthFlow(DevAuthGateway())));
    await t.pump(const Duration(seconds: 3));
    await t.pumpAndSettle();
    expect(find.text('Have an invite code?'), findsOneWidget, reason: 'phone screen');

    await t.enterText(find.byType(TextField), '0701648706');
    await t.pumpAndSettle();
    expect(find.text('701 648 706'), findsOneWidget, reason: 'leading 0 stripped');

    // Continue stays disabled until Terms & Privacy are accepted.
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    expect(find.text('Verify your phone'), findsNothing, reason: 'blocked without terms');

    await t.tap(find.textContaining('I agree to LendWise', findRichText: true));
    await t.pumpAndSettle();
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    expect(find.text('Verify your phone'), findsOneWidget, reason: 'code screen');

    for (final d in '482619'.split('')) {
      await t.tap(find.text(d).last);
      await t.pump();
    }
    await t.tap(find.text('Verify code'));
    await t.pumpAndSettle();
    expect(find.text('Create your PIN'), findsOneWidget, reason: 'pin screen');

    for (final d in '1357'.split('')) {
      await t.tap(find.text(d).last);
      await t.pump();
    }
    await t.tap(find.text('Create account'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 600));
    expect(find.text('Creating your account'), findsOneWidget);
    await t.pump(const Duration(seconds: 3));
    await t.pumpAndSettle();
    expect(find.text('Account created'), findsOneWidget, reason: 'account created');

    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    expect(find.text('Set up permissions'), findsOneWidget, reason: 'permissions sheet');
    await t.tap(find.text('Allow and continue'));
    await t.pumpAndSettle();
    expect(find.text('Verify my ID'), findsOneWidget, reason: 'home');
  });
}
