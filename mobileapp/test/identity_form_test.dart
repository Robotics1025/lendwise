import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/data/admin_units.dart';
import 'package:lendwise_mobile/features/kyc/identity_submission_screen.dart';
import 'package:lendwise_mobile/features/kyc/selfie_quality.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'support/fake_backend.dart';

/// Identity setup with both ID sides and the selfie already sent.
Future<(FakeBackend, AppState)> _open(
  WidgetTester tester, {
  List<String> documents = const ['id_front', 'id_back', 'selfie'],
}) async {
  // Tall enough that every dropdown menu shows all its choices.
  tester.view.physicalSize = const Size(900, 5000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final backend = FakeBackend();
  final state = backend.state();
  await signIn(backend, state, identity: 'not_started');
  backend.json('GET /v1/me/identity', {
    'status': 'in_progress',
    'documents': [
      for (final kind in documents) {'kind': kind},
    ],
  });
  await tester.pumpWidget(
    themed(
      IdentitySubmissionScreen(
        appState: state,
        loadAdminUnits: () async => AdminUnits.fromTree({}),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return (backend, state);
}

Finder _button(String label) => find.widgetWithText(FilledButton, label);

Future<void> _fillDetails(WidgetTester tester, String nin) async {
  final fields = find.byType(TextField);
  await tester.enterText(fields.at(0), nin);
  await tester.enterText(fields.at(1), '012345678');
  await tester.pump();
  await tester.tap(_button('Confirm'));
  await tester.pumpAndSettle();
}

Future<void> _reveal(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(
    finder,
    150,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pumpAndSettle();
}

Future<void> _choose(WidgetTester tester, String label, String option) async {
  final field = find.widgetWithText(DropdownButtonFormField<int>, label);
  await _reveal(tester, field);
  await tester.tap(field);
  await tester.pumpAndSettle();
  await tester.tap(find.text(option).last);
  await tester.pumpAndSettle();
}

Future<void> _fillPersonal(
  WidgetTester tester, {
  String gender = 'Male',
  String? year,
}) async {
  year ??= '${DateTime.now().year - 30}';
  await tester.enterText(find.widgetWithText(TextField, 'Surname'), 'Okello');
  await tester.enterText(find.widgetWithText(TextField, 'Given Name'), 'Peter');
  await tester.pump();
  await _choose(tester, 'Month', 'March');
  await _choose(tester, 'Day', '9');
  await _choose(tester, 'Year', year);
  await _reveal(tester, find.text(gender));
  await tester.tap(find.text(gender));
  await tester.pump();
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('NIN and card numbers are filtered, with errors in place', (
    tester,
  ) async {
    await _open(tester);
    expect(find.text('Enter your 14-character NIN.'), findsOneWidget);
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'xm-12');
    await tester.pump();
    expect(find.text('XM12'), findsOneWidget);
    expect(find.text('A Uganda NIN starts with CM or CF.'), findsOneWidget);
    await tester.enterText(fields.at(0), 'cm12345678abcd');
    await tester.enterText(fields.at(1), '12ab34');
    await tester.pump();
    expect(find.text('CM12345678ABCD'), findsOneWidget);
    expect(find.text('1234'), findsOneWidget);
    expect(find.text('The card number is 9 digits.'), findsOneWidget);
    expect(find.text('Enter your 9-digit card number.'), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Confirm')).onPressed, isNull);
  });

  testWidgets('a phone account is paid to its sign-in number', (tester) async {
    await _open(tester);
    await _fillDetails(tester, 'CM12345678ABCD');
    expect(find.text('Personal details'), findsOneWidget);
    await _reveal(tester, find.byKey(const ValueKey('money')));
    final money = tester.widget<TextField>(find.byKey(const ValueKey('money')));
    expect(money.readOnly, isTrue);
    expect(money.controller!.text, '0700 000 000');
    expect(
      find.text('Payouts go to the number you signed in with'),
      findsOneWidget,
    );
  });

  testWidgets('gender must match the NIN, age must be 18 to 75', (
    tester,
  ) async {
    await _open(tester);
    await _fillDetails(tester, 'CM12345678ABCD');
    await _fillPersonal(tester, gender: 'Female');
    expect(find.textContaining('Your NIN is for a man'), findsOneWidget);
    expect(find.text('Your gender and NIN do not match.'), findsOneWidget);
    expect(tester.widget<FilledButton>(_button('Continue')).onPressed, isNull);

    await tester.tap(find.text('Male'));
    await tester.pump();
    expect(find.textContaining('Your NIN is for a man'), findsNothing);
    expect(
      tester.widget<FilledButton>(_button('Continue')).onPressed,
      isNotNull,
    );

    final oldest = '${DateTime.now().year - 76}';
    await _choose(tester, 'Year', oldest);
    expect(find.text('LendWise lends to people aged 18 to 75.'), findsWidgets);
    expect(tester.widget<FilledButton>(_button('Continue')).onPressed, isNull);
  });

  testWidgets('February offers only the days it has', (tester) async {
    await _open(tester);
    await _fillDetails(tester, 'CM12345678ABCD');
    final year = DateTime.now().year - 25;
    final leap = DateTime(year, 3, 0).day == 29;
    await _choose(tester, 'Year', '$year');
    await _choose(tester, 'Month', 'February');
    final day = find.descendant(
      of: find.widgetWithText(DropdownButtonFormField<int>, 'Day'),
      matching: find.byType(DropdownButton<int>),
    );
    final items = tester.widget<DropdownButton<int>>(day).items!;
    expect(items, hasLength(leap ? 29 : 28));
  });

  testWidgets('names accept letters only and warn when they differ', (
    tester,
  ) async {
    await _open(tester);
    await _fillDetails(tester, 'CM12345678ABCD');
    await tester.enterText(
      find.widgetWithText(TextField, 'Surname'),
      'Ok3llo!',
    );
    await tester.pump();
    expect(find.text('Okllo'), findsOneWidget);
  });

  testWidgets('Continue saves the ID and keeps a refusal on that step', (
    tester,
  ) async {
    final (backend, _) = await _open(tester);
    backend.on(
      'PUT /v1/me/identity',
      (_) => http.Response(
        jsonEncode({'error': 'nin_in_use', 'detail': 'NIN in use'}),
        409,
      ),
    );
    await _fillDetails(tester, 'CM12345678ABCD');
    await _fillPersonal(tester);
    await tester.tap(_button('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Personal details'), findsOneWidget);
    expect(find.textContaining('already linked'), findsOneWidget);
    final put = backend.requests.lastWhere((r) => r.method == 'PUT');
    expect(jsonDecode(put.body), {
      'nin': 'CM12345678ABCD',
      'card_number': '012345678',
      'date_of_birth': '${DateTime.now().year - 30}-03-09',
    });

    backend.json('PUT /v1/me/identity', {'status': 'in_progress'});
    await tester.tap(_button('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Home address'), findsOneWidget);
    for (final key in [
      'privacy_notice',
      'credit_reference_check',
      'identity_verification',
      'accurate_information',
    ]) {
      expect(find.byKey(ValueKey('consent-$key')), findsOneWidget);
    }
    expect(find.text('Read the privacy policy'), findsOneWidget);
    expect(find.text('Fill in your home address.'), findsOneWidget);
  });

  testWidgets('Back asks before leaving the setup', (tester) async {
    await _open(tester);
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    expect(find.text('Leave account setup?'), findsOneWidget);
    await tester.tap(find.text('Stay'));
    await tester.pumpAndSettle();
    expect(find.text('ID card details'), findsOneWidget);
  });

  test('dark or blurry ID photos are explained before upload', () {
    expect(idPhotoProblemMessage(SelfieProblem.tooDark), contains('too dark'));
    expect(idPhotoProblemMessage(SelfieProblem.blurry), contains('blurry'));
  });
}
