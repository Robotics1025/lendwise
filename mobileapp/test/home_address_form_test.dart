import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/data/admin_units.dart';
import 'package:lendwise_mobile/features/kyc/home_address_form.dart';

import 'admin_units_test.dart' show sampleUnits;
import 'support/fake_backend.dart';

class FakeLocator implements AddressLocator {
  final FutureOr<PlaceHint> Function() answer;
  int calls = 0;
  FakeLocator(this.answer);

  @override
  Future<PlaceHint> locate() async {
    calls++;
    return answer();
  }
}

void main() {
  late HomeAddressController controller;

  Future<void> pumpForm(WidgetTester tester, {AddressLocator? locator}) async {
    controller = HomeAddressController(loadUnits: () async => sampleUnits());
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      themed(
        Scaffold(
          body: ListView(
            children: [
              HomeAddressForm(
                controller: controller,
                locator: locator ?? FakeLocator(() => const PlaceHint()),
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> pick(WidgetTester tester, String field, String option) async {
    await tester.tap(find.byKey(ValueKey('address-$field')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('sheet-search')), option);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ListTile, option));
    await tester.pumpAndSettle();
  }

  testWidgets('each level lists only the children of its parent', (
    tester,
  ) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'WAKISO');
    await tester.tap(find.byKey(const ValueKey('address-county')));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ListTile, 'BUSIRO'), findsOneWidget);
    expect(find.widgetWithText(ListTile, 'KIRA MUNICIPALITY'), findsOneWidget);
    expect(find.widgetWithText(ListTile, 'NAKAWA DIVISION'), findsNothing);
    await tester.tap(find.widgetWithText(ListTile, 'KIRA MUNICIPALITY'));
    await tester.pumpAndSettle();
    await pick(tester, 'subCounty', 'KIRA DIVISION');
    await pick(tester, 'parish', 'KIMWANYI');
    expect(controller.value.district, 'WAKISO');
    expect(controller.value.county, 'KIRA MUNICIPALITY');
    expect(controller.value.subCounty, 'KIRA DIVISION');
    expect(controller.value.parish, 'KIMWANYI');
  });

  testWidgets('the search box narrows the list', (tester) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'WAKISO');
    await tester.tap(find.byKey(const ValueKey('address-county')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('sheet-search')), 'kira');
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ListTile, 'BUSIRO'), findsNothing);
    expect(find.widgetWithText(ListTile, 'KIRA MUNICIPALITY'), findsOneWidget);
  });

  testWidgets('changing a parent clears its children', (tester) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'WAKISO');
    await pick(tester, 'county', 'KIRA MUNICIPALITY');
    await pick(tester, 'subCounty', 'KIRA DIVISION');
    await pick(tester, 'parish', 'KIRA');
    await tester.enterText(
      find.byKey(const ValueKey('address-village')),
      'Kito',
    );
    await pick(tester, 'county', 'BUSIRO');
    expect(controller.value.county, 'BUSIRO');
    expect(controller.value.subCounty, isNull);
    expect(controller.value.parish, isNull);
    expect(controller.value.village, isEmpty);
    await pick(tester, 'district', 'KAMPALA');
    expect(controller.value.district, 'KAMPALA');
    expect(controller.value.county, isNull);
  });

  testWidgets('a division with one sub county picks it', (tester) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'KAMPALA');
    await pick(tester, 'county', 'NAKAWA DIVISION');
    expect(controller.value.subCounty, 'NAKAWA');
  });

  testWidgets('a place that is not listed can be typed', (tester) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'KAMPALA');
    await pick(tester, 'county', 'NAKAWA DIVISION');
    await tester.tap(find.byKey(const ValueKey('address-parish')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('My parish is not listed'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('type-name')), 'Kyambogo');
    await tester.pump();
    await tester.tap(find.text('Use this name'));
    await tester.pumpAndSettle();
    expect(controller.value.parish, 'KYAMBOGO');
    expect(find.text('KYAMBOGO'), findsOneWidget);
  });

  testWidgets('a district with no list goes straight to typing', (
    tester,
  ) async {
    await pumpForm(tester);
    await pick(tester, 'district', 'TEREGO');
    await tester.tap(find.byKey(const ValueKey('address-county')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('type-name')), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('type-name')), 'Aringa');
    await tester.pump();
    await tester.tap(find.text('Use this name'));
    await tester.pumpAndSettle();
    expect(controller.value.county, 'ARINGA');
  });

  testWidgets('lower levels wait for the level above', (tester) async {
    await pumpForm(tester);
    await tester.tap(find.byKey(const ValueKey('address-county')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('type-name')), findsNothing);
    expect(find.text('Choose your district first'), findsWidgets);
  });

  testWidgets('current location fills what it can and asks to check', (
    tester,
  ) async {
    final locator = FakeLocator(
      () => const PlaceHint(
        administrativeArea: 'Central Region',
        subAdministrativeArea: 'Kampala',
        locality: 'Kampala',
        subLocality: 'Banda',
      ),
    );
    await pumpForm(tester, locator: locator);
    await tester.tap(find.text('Use my current location'));
    await tester.pumpAndSettle();
    expect(locator.calls, 1);
    final value = controller.value;
    expect(value.district, 'KAMPALA');
    expect(value.county, 'NAKAWA DIVISION');
    expect(value.subCounty, 'NAKAWA');
    expect(value.parish, 'BANDA');
    expect(value.village, isEmpty);
    expect(find.text('Check these details'), findsOneWidget);
  });

  testWidgets('location only as deep as it is sure', (tester) async {
    await pumpForm(
      tester,
      locator: FakeLocator(
        () => const PlaceHint(
          subAdministrativeArea: 'Wakiso',
          locality: 'Kakiri',
        ),
      ),
    );
    await tester.tap(find.text('Use my current location'));
    await tester.pumpAndSettle();
    expect(controller.value.district, 'WAKISO');
    expect(controller.value.county, 'BUSIRO');
    expect(controller.value.subCounty, isNull);
  });

  testWidgets('a refused location shows a plain message', (tester) async {
    await pumpForm(
      tester,
      locator: FakeLocator(
        () => throw const LocationProblem(
          'Location is off. Turn it on, or fill in your address below.',
        ),
      ),
    );
    await tester.tap(find.text('Use my current location'));
    await tester.pumpAndSettle();
    expect(
      find.text('Location is off. Turn it on, or fill in your address below.'),
      findsOneWidget,
    );
    expect(controller.value.district, isNull);
    expect(find.text('Check these details'), findsNothing);
  });

  testWidgets('a place outside the list says so', (tester) async {
    await pumpForm(
      tester,
      locator: FakeLocator(() => const PlaceHint(locality: 'Nairobi')),
    );
    await tester.tap(find.text('Use my current location'));
    await tester.pumpAndSettle();
    expect(controller.value.district, isNull);
    expect(find.textContaining('could not tell your district'), findsOneWidget);
  });

  testWidgets('there is no road / landmark field', (tester) async {
    await pumpForm(tester);
    expect(find.text('Road / Landmark'), findsNothing);
    expect(find.byKey(const ValueKey('address-road')), findsNothing);
    expect(find.text('Village'), findsOneWidget);
    expect(find.text('Building Name, Room # (optional)'), findsOneWidget);
  });

  test('complete needs every level down to the village', () {
    const full = HomeAddress(
      district: 'KAMPALA',
      county: 'NAKAWA DIVISION',
      subCounty: 'NAKAWA',
      parish: 'BANDA',
      village: 'Banda B',
    );
    expect(full.complete, isTrue);
    for (final missing in [
      const HomeAddress(
        county: 'NAKAWA DIVISION',
        subCounty: 'NAKAWA',
        parish: 'BANDA',
        village: 'Banda B',
      ),
      const HomeAddress(
        district: 'KAMPALA',
        subCounty: 'NAKAWA',
        parish: 'BANDA',
        village: 'Banda B',
      ),
      const HomeAddress(
        district: 'KAMPALA',
        county: 'NAKAWA DIVISION',
        parish: 'BANDA',
        village: 'Banda B',
      ),
      const HomeAddress(
        district: 'KAMPALA',
        county: 'NAKAWA DIVISION',
        subCounty: 'NAKAWA',
        village: 'Banda B',
      ),
      const HomeAddress(
        district: 'KAMPALA',
        county: 'NAKAWA DIVISION',
        subCounty: 'NAKAWA',
        parish: 'BANDA',
      ),
    ]) {
      expect(missing.complete, isFalse);
    }
  });

  test('the address line keeps the old order', () {
    const address = HomeAddress(
      district: 'KAMPALA',
      county: 'NAKAWA DIVISION',
      subCounty: 'NAKAWA',
      parish: 'BANDA',
      village: 'Banda B',
      building: 'Plot 4',
    );
    expect(address.line, 'Plot 4, Banda B, BANDA, NAKAWA, NAKAWA DIVISION');
  });
}
