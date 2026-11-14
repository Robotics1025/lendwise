import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/core/validation/form_rules.dart';
import 'package:lendwise_mobile/features/auth/phone_sign_in_screen.dart';
import 'package:lendwise_mobile/features/dashboard/security_screen.dart';

import 'phone_sign_in_test.dart' show RecordingPhone;
import 'support/fake_backend.dart';

Finder _button(String label) => find.widgetWithText(FilledButton, label);

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('a 10-digit number that is not a Uganda mobile is explained', (
    tester,
  ) async {
    final backend = FakeBackend();
    await tester.pumpWidget(
      themed(
        PhoneSignInScreen(
          appState: backend.state(),
          phoneAuthentication: RecordingPhone(),
        ),
      ),
    );
    expect(find.text('Enter your 10-digit phone number.'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '0612345678');
    await tester.pump();
    expect(find.text(ugandaNumberHint), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Continue')).onPressed, isNull);
    await tester.enterText(find.byType(TextField), '0772123456');
    await tester.pump();
    expect(find.text(ugandaNumberHint), findsNothing);
  });

  Future<FakeBackend> toPinStep(
    WidgetTester tester, {
    bool pinSet = true,
  }) async {
    final backend = FakeBackend();
    backend.json('POST /v1/auth/phone/status', {'pin_set': pinSet});
    await tester.pumpWidget(
      themed(
        PhoneSignInScreen(
          appState: backend.state()..api.token = null,
          phoneAuthentication: RecordingPhone(),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField), '0772123456');
    await tester.pump();
    await tester.tap(_button('Continue'));
    await tester.pump();
    await tester.enterText(find.byType(TextField), '12a3456');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    return backend;
  }

  testWidgets('codes and PINs take digits only; easy PINs are refused', (
    tester,
  ) async {
    final backend = await toPinStep(tester, pinSet: false);
    expect(find.text('Create your PIN'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '1212');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.textContaining('too easy'), findsOneWidget);
    expect(backend.calls, isNot(contains('POST /v1/auth/phone')));
  });

  testWidgets('forgot PIN needs a valid NIN before the new PIN', (
    tester,
  ) async {
    final backend = await toPinStep(tester);
    await tester.tap(find.text('Forgot PIN?'));
    await tester.pump();
    expect(find.text('Enter your National ID number first.'), findsOneWidget);
    final nin = find.byKey(const ValueKey('reset-nin'));
    await tester.enterText(nin, 'cm12-34');
    await tester.pump();
    expect(find.text('CM1234'), findsOneWidget);
    expect(find.text('A NIN has 14 letters and numbers.'), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField).last).enabled,
      false,
    );

    await tester.enterText(nin, 'CM12345678ABCD');
    await tester.pump();
    expect(find.text('Enter your National ID number first.'), findsNothing);
    backend.json('POST /v1/auth/phone/reset-pin', {
      'token': 't',
      'me': {'roles': <String>[]},
    });
    await tester.enterText(find.byType(TextField).last, '4829');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    final reset = backend.requests.lastWhere(
      (r) => r.url.path == '/v1/auth/phone/reset-pin',
    );
    expect(jsonDecode(reset.body)['national_id'], 'CM12345678ABCD');
  });

  testWidgets('an account without an ID can still reset its PIN', (
    tester,
  ) async {
    await toPinStep(tester);
    await tester.tap(find.text('Forgot PIN?'));
    await tester.pump();
    await tester.tap(find.text("I haven't added my National ID yet"));
    await tester.pump();
    expect(find.byKey(const ValueKey('reset-nin')), findsNothing);
    expect(tester.widget<TextField>(find.byType(TextField).last).enabled, true);
  });

  testWidgets('change PIN refuses the same PIN and easy PINs in place', (
    tester,
  ) async {
    final backend = FakeBackend();
    backend.on('POST /v1/me/pin', (_) => http.Response('{}', 200));
    await tester.pumpWidget(themed(SecurityScreen(appState: backend.state())));
    await tester.tap(find.text('Change').first);
    await tester.pumpAndSettle();
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), '48a29');
    await tester.enterText(fields.at(1), '4829');
    await tester.pump();
    expect(
      find.text('Your new PIN must be different from your current PIN.'),
      findsWidgets,
    );
    expect(tester.widget<FilledButton>(_button('Save')).onPressed, isNull);
    await tester.enterText(fields.at(1), '2580');
    await tester.pump();
    expect(find.textContaining('too easy'), findsWidgets);
    await tester.enterText(fields.at(1), '3071');
    await tester.pump();
    expect(tester.widget<FilledButton>(_button('Save')).onPressed, isNotNull);
  });
}
