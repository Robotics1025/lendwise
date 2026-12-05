import 'dart:convert';
import 'dart:io' show gzip;

import 'package:flutter/services.dart' show rootBundle;

/// Where the bundled tree lives. See assets/admin_units/README.md for its source.
const adminUnitsAsset = 'assets/admin_units/uganda_admin_units.json.gz';

const _suffixes = [
  'SUB COUNTY',
  'SUBCOUNTY',
  'TOWN COUNCIL',
  'MUNICIPAL COUNCIL',
  'MUNICIPALITY',
  'CAPITAL CITY',
  'CITY',
  'DIVISION',
  'DISTRICT',
  'COUNTY',
  'REGION',
  'WARD',
  'PARISH',
  'VILLAGE',
  'TC',
];

/// Spellings people and map services use for the same place.
const _aliases = {'LUBAGA': 'RUBAGA', 'SSEMBABULE': 'SEMBABULE'};

/// Upper case, no punctuation and no 'District' / 'Division' / 'Town Council'
/// style endings, so 'Nakawa Division' and 'NAKAWA' compare equal.
String normaliseAdminName(String name) {
  var text = name
      .toUpperCase()
      .replaceAll(RegExp(r'[^A-Z0-9]+'), ' ')
      .trim()
      .replaceAll(RegExp(r'\s+'), ' ');
  var changed = true;
  while (changed) {
    changed = false;
    for (final suffix in _suffixes) {
      if (text.endsWith(' $suffix')) {
        text = text.substring(0, text.length - suffix.length - 1).trim();
        changed = true;
      }
    }
  }
  return _aliases[text] ?? text;
}

/// What the phone's geocoder says about where it is.
class PlaceHint {
  final String? administrativeArea;
  final String? subAdministrativeArea;
  final String? locality;
  final String? subLocality;
  const PlaceHint({
    this.administrativeArea,
    this.subAdministrativeArea,
    this.locality,
    this.subLocality,
  });
}

/// The parts of a home address we are sure about; null means "ask the person".
class AddressGuess {
  final String? district;
  final String? county;
  final String? subCounty;
  final String? parish;
  const AddressGuess({this.district, this.county, this.subCounty, this.parish});

  bool get isEmpty =>
      district == null && county == null && subCounty == null && parish == null;
}

typedef _Tree = Map<String, Map<String, Map<String, List<String>>>>;

/// Uganda's districts, counties / divisions, sub counties and parishes.
class AdminUnits {
  final _Tree _tree;
  AdminUnits.fromTree(this._tree);

  /// Reads the gzipped JSON asset: {"v":1,"t":[[district,[[county,[[sub,[parish]]]]]]]}.
  factory AdminUnits.decode(List<int> gzipped) {
    final data = jsonDecode(utf8.decode(gzip.decode(gzipped))) as Map;
    final _Tree tree = {};
    for (final district in data['t'] as List) {
      final counties = tree[district[0] as String] = {};
      for (final county in district[1] as List) {
        final subs = counties[county[0] as String] = {};
        for (final sub in county[1] as List) {
          subs[sub[0] as String] = List<String>.from(sub[1] as List);
        }
      }
    }
    return AdminUnits.fromTree(tree);
  }

  static Future<AdminUnits>? _bundled;

  /// The bundled tree, read once on first use so app start is not slowed.
  static Future<AdminUnits> bundled() => _bundled ??= rootBundle
      .load(adminUnitsAsset)
      .then((data) => AdminUnits.decode(data.buffer.asUint8List()))
      .catchError((Object error) {
        _bundled = null;
        throw error;
      });

  static List<String> _sorted(Iterable<String>? names) =>
      (names?.toList() ?? <String>[])..sort();

  List<String> get districts => _sorted(_tree.keys);

  List<String> counties(String? district) => _sorted(_tree[district]?.keys);

  List<String> subCounties(String? district, String? county) =>
      _sorted(_tree[district]?[county]?.keys);

  List<String> parishes(String? district, String? county, String? subCounty) =>
      _sorted(_tree[district]?[county]?[subCounty]);

  /// Maps a geocoder result onto the tree, as deep as it matches without doubt.
  AddressGuess matchPlace(PlaceHint place) {
    bool isRegion(String? value) =>
        value != null &&
        RegExp(r'\bregion\b', caseSensitive: false).hasMatch(value);
    final usable = [
      place.subAdministrativeArea,
      place.administrativeArea,
      place.locality,
      place.subLocality,
    ].whereType<String>().where((v) => v.trim().isNotEmpty && !isRegion(v));

    String? district;
    for (final value in usable) {
      final name = normaliseAdminName(value);
      final hit = _tree.keys.where((d) => normaliseAdminName(d) == name);
      if (hit.length == 1) {
        district = hit.single;
        break;
      }
    }
    if (district == null) return const AddressGuess();
    final districtName = normaliseAdminName(district);

    // Every unit in the district as a path: [county], [county, sub], [county, sub, parish].
    final levels = <List<List<String>>>[[], [], []];
    _tree[district]!.forEach((county, subs) {
      levels[0].add([county]);
      subs.forEach((sub, parishes) {
        levels[1].add([county, sub]);
        for (final parish in parishes) {
          levels[2].add([county, sub, parish]);
        }
      });
    });

    // Each geocoder name counts at the highest level it names, so 'Nakawa'
    // means the division, not the parish of the same name.
    final clues = <List<List<String>>>[];
    for (final value in {
      place.subAdministrativeArea,
      place.locality,
      place.subLocality,
    }.whereType<String>()) {
      if (isRegion(value)) continue;
      final name = normaliseAdminName(value);
      if (name.isEmpty || name == districtName) continue;
      for (final level in levels) {
        final hits = level
            .where((path) => normaliseAdminName(path.last) == name)
            .toList();
        if (hits.isNotEmpty) {
          clues.add(hits);
          break;
        }
      }
    }
    clues.sort((a, b) => a.first.length.compareTo(b.first.length));

    bool prefix(List<String> a, List<String> b) {
      for (var i = 0; i < a.length; i++) {
        if (a[i] != b[i]) return false;
      }
      return true;
    }

    var paths = <List<String>>[[]];
    for (final hits in clues) {
      final next = <List<String>>[
        for (final path in paths)
          for (final hit in hits)
            if (path.length <= hit.length && prefix(path, hit))
              hit
            else if (hit.length < path.length && prefix(hit, path))
              path,
      ];
      if (next.isNotEmpty) paths = next; // A clue that disagrees is ignored.
    }

    // Keep only what every remaining path agrees on.
    final agreed = <String>[];
    for (var i = 0; i < paths.first.length; i++) {
      final name = paths.first[i];
      if (paths.every((p) => p.length > i && p[i] == name)) {
        agreed.add(name);
      } else {
        break;
      }
    }
    // A county / division with a single sub county leaves no choice.
    if (agreed.length == 1) {
      final subs = subCounties(district, agreed[0]);
      if (subs.length == 1) agreed.add(subs.single);
    }
    return AddressGuess(
      district: district,
      county: agreed.isNotEmpty ? agreed[0] : null,
      subCounty: agreed.length > 1 ? agreed[1] : null,
      parish: agreed.length > 2 ? agreed[2] : null,
    );
  }
}
