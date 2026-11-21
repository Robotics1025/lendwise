import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/flow/auth_flow.dart';
import 'package:lendwise_mobile/screens/auth/account_screens.dart';
import 'package:lendwise_mobile/screens/auth/code_screen.dart';
import 'package:lendwise_mobile/screens/auth/phone_screen.dart';
import 'package:lendwise_mobile/screens/auth/pin_screen.dart';
import 'package:lendwise_mobile/screens/auth/referral_screen.dart';
import 'package:lendwise_mobile/screens/home/home_model.dart';
import 'package:lendwise_mobile/screens/home/home_screen.dart';
import 'package:lendwise_mobile/screens/launch/splash_screen.dart';

/// Renders each screen at the Figma frame size (390 × 844) in both modes so
/// the output can be compared with the design. Run with --update-goldens.
void main() {
  setUpAll(() async {
    final font = FontLoader('DM Sans')
      ..addFont(Future.value(ByteData.sublistView(
          File('assets/fonts/DMSans.ttf').readAsBytesSync())));
    await font.load();
  });

  Future<void> shoot(WidgetTester tester, String name, Widget screen,
      {Duration settle = const Duration(seconds: 3)}) async {
    for (final b in Brightness.values) {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      tester.view.padding = const FakeViewPadding(top: 54 * 3, bottom: 34 * 3);
      await tester.pumpWidget(MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: lwTheme(b),
        home: screen,
      ));
      await tester.pump(settle);
      await expectLater(find.byType(MaterialApp),
          matchesGoldenFile('goldens/${name}_${b.name}.png'));
      await tester.pumpWidget(const SizedBox());
    }
    tester.view.reset();
  }

  AuthFlow flow({String digits = '', String? referral}) =>
      AuthFlow(DevAuthGateway())
        ..setDigits(digits)
        ..setReferral(referral);

  testWidgets('SP3 splash', (t) async {
    await shoot(t, 'sp3_splash', SplashScreen(onDone: () {}),
        settle: const Duration(milliseconds: 1500));
  });
  testWidgets('OB2 phone', (t) async {
    await shoot(
        t,
        'ob2_phone',
        PhoneScreen.signUp(
            flow: flow(),
            onContinue: () {},
            onReferral: () {},
            onTerms: () {},
            onPrivacy: () {}));
  });
  testWidgets('OB2f phone and referral', (t) async {
    await shoot(
        t,
        'ob2f_phone_referral',
        PhoneScreen.signUp(
            flow: flow(digits: '701648706', referral: 'RUTH256'),
            onContinue: () {},
            onReferral: () {},
            onTerms: () {},
            onPrivacy: () {}));
  });
  testWidgets('OB2b referral', (t) async {
    await shoot(t, 'ob2b_referral',
        ReferralScreen(flow: AuthFlow(DevAuthGateway()), onDone: () {}));
  });
  testWidgets('OB3 code', (t) async {
    await shoot(
        t,
        'ob3_code',
        CodeScreen(
            flow: flow(digits: '701648706'),
            onBack: () {},
            onVerified: () {}));
  });
  testWidgets('OB4 pin', (t) async {
    await shoot(t, 'ob4_pin',
        PinScreen.create(onBack: () {}, onSubmit: (_) async => true));
  });
  testWidgets('OB5 created', (t) async {
    await shoot(t, 'ob5_created', AccountCreatedScreen(onContinue: () {}));
  });
  testWidgets('AC3 locked', (t) async {
    await shoot(
        t,
        'ac3_locked',
        AppLockedScreen(
            firstName: 'Ruth',
            avatar: null,
            onFingerprint: () {},
            onUsePin: () {}));
  });
  testWidgets('H1 home', (t) async {
    await shoot(t, 'h1_home', const HomeScreen(name: 'Ruth Atim'));
  });
  testWidgets('H3 home', (t) async {
    await shoot(t, 'h3_home',
        const HomeScreen(view: HomeStates.ready, name: 'Ruth Atim'));
  });
}
