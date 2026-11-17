import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/core/validation/form_rules.dart';
import 'package:lendwise_mobile/features/kyc/credit_questions_screen.dart';

import 'support/fake_backend.dart';

Finder _button(String label) => find.widgetWithText(FilledButton, label);

Future<void> _wait(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 150));
  }
}

/// Answers each question with something acceptable until [title] is showing.
Future<void> _until(WidgetTester tester, String title) async {
  for (var guard = 0; guard < 30; guard++) {
    if (find.text(title).evaluate().isNotEmpty) return;
    final next = find.byType(FilledButton);
    if (find.byKey(const ValueKey('contact-phone')).evaluate().isNotEmpty) {
      final first = find.text('Family contact').evaluate().isNotEmpty;
      await tester.enterText(
        find.byKey(const ValueKey('contact-phone')),
        first ? '0772000001' : '0772000002',
      );
      await tester.enterText(
        find.byKey(const ValueKey('contact-name')),
        'Jane Doe',
      );
      await tester.pump();
      await tester.tap(next);
    } else if (find.text('Select education level').evaluate().isNotEmpty ||
        find.text('Select an industry').evaluate().isNotEmpty) {
      await tester.tap(find.byType(InkWell).first);
      await _wait(tester);
      await tester.tap(find.byType(ListTile).first);
      await _wait(tester);
      await tester.tap(next);
    } else if (next.evaluate().isNotEmpty) {
      await tester.enterText(find.byType(TextField).first, 'Teacher');
      await tester.pump();
      await tester.tap(next);
    } else {
      await tester.tap(find.byType(ListTile).last);
    }
    await _wait(tester);
  }
  fail('never reached "$title"');
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  Future<FakeBackend> open(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final backend = FakeBackend();
    final state = backend.state();
    await signIn(backend, state); // signed in as +256700000000
    backend.json('PUT /v1/me/credit-profile', {});
    await tester.pumpWidget(themed(CreditQuestionsScreen(appState: state)));
    await _wait(tester);
    return backend;
  }

  testWidgets('job role and other income have length limits in place', (
    tester,
  ) async {
    await open(tester);
    await _until(tester, 'What is your job role?');
    await tester.enterText(find.byType(TextField), 'x' * 101);
    await tester.pump();
    expect(find.text('Too long. Use at most 100 characters.'), findsOneWidget);
    expect(find.text('Check your answer.'), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Next')).onPressed, isNull);

    await tester.enterText(find.byType(TextField), 'Teacher');
    await tester.pump();
    await _until(
      tester,
      'If you have any other sources of income, please describe them',
    );
    await tester.enterText(find.byType(TextField), 'x');
    await tester.pump();
    expect(find.text('Enter at least 2 characters.'), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Next')).onPressed, isNull);
  });

  testWidgets('contacts cannot be your own number or repeat each other', (
    tester,
  ) async {
    final backend = await open(tester);
    await _until(tester, 'Family contact');
    final phone = find.byKey(const ValueKey('contact-phone'));
    await tester.enterText(phone, '0700000000');
    await tester.enterText(find.byKey(const ValueKey('contact-name')), 'Mum');
    await tester.pump();
    expect(
      find.text("Use someone else's number, not your own."),
      findsOneWidget,
    );
    expect(tester.widget<FilledButton>(_button('Next')).onPressed, isNull);
    await tester.enterText(phone, '0612345678');
    await tester.pump();
    expect(find.text(ugandaNumberHint), findsOneWidget);
    await tester.enterText(phone, '0772000001');
    await tester.pump();
    await tester.tap(_button('Next'));
    await _wait(tester);

    await _until(tester, 'Reference contact');
    await tester.enterText(phone, '0772000001');
    await tester.enterText(find.byKey(const ValueKey('contact-name')), 'Ben');
    await tester.pump();
    expect(
      find.text('Use a different number from your family contact.'),
      findsOneWidget,
    );
    await tester.enterText(phone, '0772000002');
    await tester.pump();
    await tester.tap(_button('Next'));
    await _wait(tester);

    await _until(tester, "What's your email?");
    final email = find.byKey(const ValueKey('text-email'));
    expect(
      tester.widget<TextField>(email).keyboardType,
      TextInputType.emailAddress,
    );
    await tester.enterText(email, 'jane@');
    await tester.pump();
    expect(find.textContaining('name@example.com'), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Next')).onPressed, isNull);
    await tester.enterText(email, 'jane@example.com');
    await tester.pump();
    await tester.tap(_button('Next'));
    await _wait(tester);
    await tester.tap(find.byType(ListTile).last);
    await _wait(tester);

    final put = backend.requests.lastWhere(
      (r) => r.url.path == '/v1/me/credit-profile',
    );
    final body = jsonDecode(put.body) as Map<String, dynamic>;
    expect(body['family_phone'], '+256772000001');
    expect(body['reference_phone'], '+256772000002');
    expect(body['email'], 'jane@example.com');
  });
}
