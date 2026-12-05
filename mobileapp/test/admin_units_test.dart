import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/data/admin_units.dart';
import 'package:lendwise_mobile/data/uganda_districts.dart';

/// A small tree shaped like the bundled one.
AdminUnits sampleUnits() => AdminUnits.fromTree({
  'KAMPALA': {
    'NAKAWA DIVISION': {
      'NAKAWA': ['BANDA', 'NAKAWA', 'NTINDA'],
    },
    'CENTRAL DIVISION': {
      'CENTRAL': ['KOLOLO I', 'NAKASERO II'],
    },
  },
  'WAKISO': {
    'BUSIRO': {
      'KAKIRI': ['KAKIRI A'],
      'KAKIRI TOWN COUNCIL': ['KAKIRI B'],
      'WAKISO': ['WAKISO PARISH'],
    },
    'KIRA MUNICIPALITY': {
      'KIRA DIVISION': ['KIRA', 'KIMWANYI'],
      'NAMUGONGO DIVISION': ['BWEYOGERERE'],
    },
  },
});

void main() {
  group('normaliseAdminName', () {
    test('ignores case, punctuation and unit suffixes', () {
      expect(normaliseAdminName('Nakawa Division'), 'NAKAWA');
      expect(normaliseAdminName('Kampala District'), 'KAMPALA');
      expect(normaliseAdminName('Kampala Capital City'), 'KAMPALA');
      expect(normaliseAdminName('Kira Town Council'), 'KIRA');
      expect(normaliseAdminName('Kira Municipality'), 'KIRA');
      expect(normaliseAdminName("  st. mary's   ward "), 'ST MARY S');
      expect(normaliseAdminName('Mbale City'), 'MBALE');
    });
  });

  group('AdminUnits lookups', () {
    final units = sampleUnits();

    test('lists only the children of the chosen parent', () {
      expect(units.counties('KAMPALA'), [
        'CENTRAL DIVISION',
        'NAKAWA DIVISION',
      ]);
      expect(units.subCounties('KAMPALA', 'NAKAWA DIVISION'), ['NAKAWA']);
      expect(units.parishes('KAMPALA', 'NAKAWA DIVISION', 'NAKAWA'), [
        'BANDA',
        'NAKAWA',
        'NTINDA',
      ]);
    });

    test('unknown or missing parents give empty lists', () {
      expect(units.counties('TEREGO'), isEmpty);
      expect(units.counties(null), isEmpty);
      expect(units.subCounties('KAMPALA', 'NOWHERE'), isEmpty);
      expect(units.parishes('KAMPALA', null, null), isEmpty);
    });
  });

  group('matchPlace', () {
    final units = sampleUnits();

    test('Kampala, Banda fills the whole chain', () {
      final guess = units.matchPlace(
        const PlaceHint(
          administrativeArea: 'Central Region',
          subAdministrativeArea: 'Kampala',
          locality: 'Kampala',
          subLocality: 'Banda',
        ),
      );
      expect(guess.district, 'KAMPALA');
      expect(guess.county, 'NAKAWA DIVISION');
      expect(guess.subCounty, 'NAKAWA');
      expect(guess.parish, 'BANDA');
    });

    test('a name that is a division and a parish stays at the division', () {
      final guess = units.matchPlace(
        const PlaceHint(locality: 'Kampala', subLocality: 'Nakawa Division'),
      );
      expect(guess.county, 'NAKAWA DIVISION');
      // The only sub county of the division is certain.
      expect(guess.subCounty, 'NAKAWA');
      expect(guess.parish, isNull);
    });

    test('a sub county found alone also gives its county', () {
      final guess = units.matchPlace(
        const PlaceHint(subAdministrativeArea: 'Wakiso', locality: 'Kira'),
      );
      expect(guess.district, 'WAKISO');
      expect(guess.county, 'KIRA MUNICIPALITY');
      expect(guess.subCounty, isNull, reason: 'Kira Division vs. parish Kira');
    });

    test('ambiguous names are left for the person, shared parents kept', () {
      final guess = units.matchPlace(
        const PlaceHint(subAdministrativeArea: 'Wakiso', locality: 'Kakiri'),
      );
      expect(guess.district, 'WAKISO');
      // KAKIRI and KAKIRI TOWN COUNCIL are both in Busiro.
      expect(guess.county, 'BUSIRO');
      expect(guess.subCounty, isNull);
    });

    test('the district name itself is not reused for lower levels', () {
      final guess = units.matchPlace(
        const PlaceHint(subAdministrativeArea: 'Wakiso', locality: 'Wakiso'),
      );
      expect(guess.district, 'WAKISO');
      expect(guess.county, isNull);
      expect(guess.subCounty, isNull);
    });

    test('a region is never taken for a division', () {
      final guess = units.matchPlace(
        const PlaceHint(
          administrativeArea: 'Central Region',
          locality: 'Kampala',
        ),
      );
      expect(guess.district, 'KAMPALA');
      expect(guess.county, isNull);
    });

    test('a place outside the tree fills nothing', () {
      final guess = units.matchPlace(const PlaceHint(locality: 'Nairobi'));
      expect(guess.district, isNull);
      expect(guess.county, isNull);
      expect(guess.isEmpty, isTrue);
    });
  });

  group('bundled data', () {
    late AdminUnits units;
    setUpAll(() {
      units = AdminUnits.decode(
        File('assets/admin_units/uganda_admin_units.json.gz').readAsBytesSync(),
      );
    });

    test('Kampala -> Nakawa Division -> Nakawa -> Banda', () {
      expect(units.counties('KAMPALA'), contains('NAKAWA DIVISION'));
      expect(units.subCounties('KAMPALA', 'NAKAWA DIVISION'), ['NAKAWA']);
      expect(
        units.parishes('KAMPALA', 'NAKAWA DIVISION', 'NAKAWA'),
        contains('BANDA'),
      );
      final guess = units.matchPlace(
        const PlaceHint(subAdministrativeArea: 'Kampala', subLocality: 'Banda'),
      );
      expect(
        [guess.district, guess.county, guess.subCounty, guess.parish],
        ['KAMPALA', 'NAKAWA DIVISION', 'NAKAWA', 'BANDA'],
      );
    });

    test('every district the app lists is known or deliberately free text', () {
      final missing = ugandaDistricts
          .where((d) => units.counties(d).isEmpty)
          .toList();
      expect(missing, ['TEREGO']);
    });
  });
}
