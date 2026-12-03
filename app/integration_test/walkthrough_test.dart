// A robot walkthrough of the app for Firebase Test Lab (recorded on video).
// Uses the Firebase test number +256 700 000 888 (code 135790): no real SMS is sent.
// Run on Test Lab only; it talks to the live API.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:lendwise_mobile/main.dart' as app;
import 'package:lendwise_mobile/api/firebase_setup.dart' show ensureFirebase;

Future<void> wait(WidgetTester t, [int seconds = 2]) async {
  for (var i = 0; i < seconds * 10; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<bool> waitFor(WidgetTester t, Finder f, {int seconds = 30}) async {
  for (var i = 0; i < seconds * 10; i++) {
    await t.pump(const Duration(milliseconds: 100));
    if (f.evaluate().isNotEmpty) return true;
  }
  return false;
}

Future<void> tapIf(WidgetTester t, Finder f) async {
  if (f.evaluate().isNotEmpty) {
    await t.tap(f.first, warnIfMissed: false);
    await wait(t);
  }
}

Future<void> keypad(WidgetTester t, String digits) async {
  for (final d in digits.split('')) {
    await t.tap(find.text(d).last, warnIfMissed: false);
    await wait(t, 1);
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('walk through sign-up and the main screens', (t) async {
    // Test numbers only: skip the reCAPTCHA / Play Integrity check, which opens Chrome on
    // cloud test phones. Never set in the real app.
    await ensureFirebase();
    await FirebaseAuth.instance.setSettings(appVerificationDisabledForTesting: true);
    app.main();
    await wait(t, 6); // splash

    // Welcome / sign-up choice, whichever the app shows first.
    await tapIf(t, find.text('Create account'));
    await tapIf(t, find.text('Get started'));
    expect(await waitFor(t, find.byType(TextField)), isTrue, reason: 'phone screen');
    await t.enterText(find.byType(TextField).first, '700000888');
    await wait(t);
    await tapIf(t, find.text('Continue'));

    expect(await waitFor(t, find.text('Verify your phone'), seconds: 60), isTrue, reason: 'code screen');
    await keypad(t, '135790');
    await tapIf(t, find.text('Verify code'));

    // New account: create a PIN. Existing account (an earlier run): enter it.
    await waitFor(t, find.textContaining('PIN'), seconds: 60);
    await wait(t, 2);
    await keypad(t, '2580');
    await tapIf(t, find.text('Create account'));
    await tapIf(t, find.text('Sign in'));
    await tapIf(t, find.text('Log in'));
    await wait(t, 10);
    await tapIf(t, find.text('Continue'));
    await tapIf(t, find.text('Not now'));

    // Home and the main tabs.
    await wait(t, 6);
    await tapIf(t, find.text('Verify my ID'));
    await wait(t, 4);
    final back = find.byTooltip('Back');
    if (back.evaluate().isNotEmpty) await tapIf(t, back);
    await t.pageBack().catchError((_) {});
    await wait(t, 3);
    for (final label in ['My level', 'Invite', 'Borrow', 'Repay']) {
      await tapIf(t, find.text(label));
      await wait(t, 3);
      await t.pageBack().catchError((_) {});
      await wait(t, 2);
    }
    await wait(t, 4);
  }, timeout: const Timeout(Duration(minutes: 8)));
}
