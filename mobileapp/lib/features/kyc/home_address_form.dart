import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/admin_units.dart';
import '../../data/uganda_districts.dart';

/// A home address as the borrower entered it.
class HomeAddress {
  final String? district;
  final String? county;
  final String? subCounty;
  final String? parish;
  final String village;
  final String building;
  const HomeAddress({
    this.district,
    this.county,
    this.subCounty,
    this.parish,
    this.village = '',
    this.building = '',
  });

  /// Every level from district down to village is filled in.
  bool get complete =>
      [
        district,
        county,
        subCounty,
        parish,
      ].every((part) => part != null && part.trim().isNotEmpty) &&
      village.trim().isNotEmpty;

  /// No typed part is longer than the form allows.
  bool get withinLimits =>
      village.length <= villageMaxLength &&
      building.length <= buildingMaxLength;

  /// Everything below the district, smallest part first, as the API expects.
  String get line => [
    building,
    village,
    parish ?? '',
    subCounty ?? '',
    county ?? '',
  ].map((part) => part.trim()).where((part) => part.isNotEmpty).join(', ');
}

const villageMaxLength = 60;
const buildingMaxLength = 80;
const placeNameMaxLength = 60;

/// Holds the address while the borrower fills it in, so it survives scrolling.
class HomeAddressController extends ChangeNotifier {
  final village = TextEditingController();
  final building = TextEditingController();
  String? _district;
  String? _county;
  String? _subCounty;
  String? _parish;
  AdminUnits? _units;
  late final Future<AdminUnits> units;

  HomeAddressController({Future<AdminUnits> Function()? loadUnits}) {
    units = (loadUnits ?? AdminUnits.bundled)().catchError(
      // Without the lists every level is typed by hand; nobody is blocked.
      (Object _) => AdminUnits.fromTree({}),
    );
    units.then((value) {
      _units = value;
      notifyListeners();
    });
    for (final field in [village, building]) {
      field.addListener(notifyListeners);
    }
  }

  HomeAddress get value => HomeAddress(
    district: _district,
    county: _county,
    subCounty: _subCounty,
    parish: _parish,
    village: village.text.trim(),
    building: building.text.trim(),
  );

  List<String> get counties => _units?.counties(_district) ?? const [];
  List<String> get subCounties =>
      _units?.subCounties(_district, _county) ?? const [];
  List<String> get parishes =>
      _units?.parishes(_district, _county, _subCounty) ?? const [];

  void setDistrict(String? name) {
    if (name == _district) return;
    _district = name;
    _setCounty(null);
    notifyListeners();
  }

  void setCounty(String? name) {
    if (name == _county) return;
    _setCounty(name);
    // A county / division with a single sub county leaves no choice.
    final only = subCounties;
    if (name != null && only.length == 1) _setSubCounty(only.single);
    notifyListeners();
  }

  void setSubCounty(String? name) {
    if (name == _subCounty) return;
    _setSubCounty(name);
    notifyListeners();
  }

  void setParish(String? name) {
    if (name == _parish) return;
    _setParish(name);
    notifyListeners();
  }

  void _setCounty(String? name) {
    _county = name;
    _setSubCounty(null);
  }

  void _setSubCounty(String? name) {
    _subCounty = name;
    _setParish(null);
  }

  void _setParish(String? name) {
    if (name != _parish) village.clear();
    _parish = name;
  }

  /// Fills in what the location matched; leaves the rest for the person.
  void apply(AddressGuess guess) {
    if (guess.district != null) {
      _district = guess.district;
      _county = guess.county;
      _subCounty = guess.subCounty;
      _setParish(guess.parish);
    }
    notifyListeners();
  }

  @override
  void dispose() {
    village.dispose();
    building.dispose();
    super.dispose();
  }
}

/// Why the phone could not tell us where it is, in plain words.
class LocationProblem implements Exception {
  final String message;
  const LocationProblem(this.message);
  @override
  String toString() => message;
}

/// Finds where the phone is and what the map calls that place.
abstract class AddressLocator {
  Future<PlaceHint> locate();
}

/// GPS through geolocator, names through the phone's own geocoder (no API key).
class DeviceAddressLocator implements AddressLocator {
  const DeviceAddressLocator();

  @override
  Future<PlaceHint> locate() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const LocationProblem(
        'Location is turned off on this phone. Turn it on and try again, or fill in your address below.',
      );
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      throw const LocationProblem(
        'No problem. Fill in your address below, or allow location to fill it for you.',
      );
    }
    if (permission == LocationPermission.deniedForever) {
      throw const LocationProblem(
        'Location is not allowed for LendWise. You can allow it in your phone settings, or fill in your address below.',
      );
    }
    final Position position;
    try {
      position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );
    } catch (_) {
      throw const LocationProblem(
        'We could not find your location. Try again near a window or outside, or fill in your address below.',
      );
    }
    var places = const <Placemark>[];
    try {
      places = await Geocoding(locale: const Locale('en'))
          .placemarkFromCoordinates(position.latitude, position.longitude);
    } catch (_) {
      // Treated like "no result" below.
    }
    if (places.isEmpty) {
      throw const LocationProblem(
        'We found you but could not look up the place name. Please fill in your address below.',
      );
    }
    final place = places.first;
    return PlaceHint(
      administrativeArea: place.administrativeArea,
      subAdministrativeArea: place.subAdministrativeArea,
      locality: place.locality,
      subLocality: place.subLocality,
    );
  }
}

const _typeOwn = '\u0000type-own';

/// District, county / division, sub county and parish pickers, then village
/// and building as text. One button fills them from the phone's location.
class HomeAddressForm extends StatefulWidget {
  final HomeAddressController controller;
  final AddressLocator locator;
  final List<String> districts;
  const HomeAddressForm({
    super.key,
    required this.controller,
    this.locator = const DeviceAddressLocator(),
    this.districts = ugandaDistricts,
  });

  @override
  State<HomeAddressForm> createState() => _HomeAddressFormState();
}

class _HomeAddressFormState extends State<HomeAddressForm> {
  bool _locating = false;
  bool _filled = false;
  String? _problem;

  HomeAddressController get _c => widget.controller;

  Future<void> _useLocation() async {
    setState(() {
      _locating = true;
      _problem = null;
      _filled = false;
    });
    try {
      final place = await widget.locator.locate();
      final units = await _c.units;
      final guess = units.matchPlace(place);
      _c.apply(guess);
      if (!mounted) return;
      setState(() {
        if (guess.district == null) {
          _problem = 'We could not tell your district from your location. Please choose it below.';
        }
        _filled = !guess.isEmpty;
      });
    } on LocationProblem catch (problem) {
      if (mounted) setState(() => _problem = problem.message);
    } catch (_) {
      if (mounted) {
        setState(
          () => _problem = 'We could not use your location. Please fill in your address below.',
        );
      }
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _choose({
    required String title,
    required String noun,
    required List<String> options,
    required String? selected,
    required ValueChanged<String> chosen,
    bool allowTyping = true,
  }) async {
    var picked = options.isEmpty && allowTyping
        ? _typeOwn
        : await showBlurSheet<String>(
            context,
            builder: (_) => AdminSearchSheet(
              title: title,
              hint: 'Search for $title',
              options: options,
              selected: selected,
              notListed: allowTyping ? 'My $noun is not listed' : null,
            ),
          );
    if (picked == _typeOwn && mounted) {
      picked = await showBlurSheet<String>(
        context,
        builder: (_) => _TypeNameSheet(title: title, noun: noun),
      );
    }
    if (picked != null && picked != _typeOwn) chosen(picked);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _c,
    builder: (context, _) {
      final value = _c.value;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          OutlinedButton.icon(
            onPressed: _locating ? null : _useLocation,
            style: OutlinedButton.styleFrom(
              foregroundColor: context.lwPrimary,
              side: BorderSide(color: context.lwPrimary),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
              ),
            ),
            icon: _locating
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: context.lwPrimary,
                    ),
                  )
                : const Icon(LucideIcons400.locateFixed, size: 20),
            label: const Text(
              'Use my current location',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              'We only use it to fill in this form.',
              style: TextStyle(color: context.lw.textMuted, fontSize: 13),
            ),
          ),
          if (_problem != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  _problem!,
                  style: TextStyle(color: context.lw.danger, fontSize: 15),
                ),
              ),
            ),
          if (_filled)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Row(
                children: [
                  Icon(LucideIcons400.info, size: 18, color: context.lw.info),
                  const SizedBox(width: 8),
                  Text(
                    'Check these details',
                    style: TextStyle(
                      color: context.lw.info,
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 18),
          _picker(
            field: 'district',
            label: 'District',
            value: value.district,
            onTap: () => _choose(
              title: 'District',
              noun: 'district',
              options: widget.districts,
              selected: value.district,
              chosen: _c.setDistrict,
              allowTyping: false,
            ),
          ),
          _picker(
            field: 'county',
            label: 'County / Division',
            value: value.county,
            waitingFor: value.district == null ? 'district' : null,
            onTap: () => _choose(
              title: 'County / Division',
              noun: 'county / division',
              options: _c.counties,
              selected: value.county,
              chosen: _c.setCounty,
            ),
          ),
          _picker(
            field: 'subCounty',
            label: 'Sub county',
            value: value.subCounty,
            waitingFor: value.county == null ? 'county / division' : null,
            onTap: () => _choose(
              title: 'Sub county',
              noun: 'sub county',
              options: _c.subCounties,
              selected: value.subCounty,
              chosen: _c.setSubCounty,
            ),
          ),
          _picker(
            field: 'parish',
            label: 'Parish',
            value: value.parish,
            waitingFor: value.subCounty == null ? 'sub county' : null,
            onTap: () => _choose(
              title: 'Parish',
              noun: 'parish',
              options: _c.parishes,
              selected: value.parish,
              chosen: _c.setParish,
            ),
          ),
          for (final (field, controller, label, max) in [
            ('village', _c.village, 'Village', villageMaxLength),
            (
              'building',
              _c.building,
              'Building Name, Room # (optional)',
              buildingMaxLength,
            ),
          ])
            _text(field, controller, label, max),
        ],
      );
    },
  );

  Widget _picker({
    required String field,
    required String label,
    required String? value,
    required VoidCallback onTap,
    String? waitingFor,
  }) {
    final enabled = waitingFor == null;
    return Padding(
      padding: const EdgeInsets.only(bottom: 18),
      child: InkWell(
        key: ValueKey('address-$field'),
        borderRadius: BorderRadius.circular(10),
        onTap: enabled ? onTap : null,
        child: InputDecorator(
          isEmpty: value == null,
          decoration: InputDecoration(
            labelText: value == null ? null : label,
            filled: false,
            enabled: enabled,
            helperText: enabled ? null : 'Choose your $waitingFor first',
            helperStyle: TextStyle(color: context.lw.textMuted),
            labelStyle: TextStyle(color: context.lw.textMuted),
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 18,
              vertical: 18,
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(color: context.lw.textMuted),
            ),
            disabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(
                color: context.lw.textMuted.withValues(alpha: 0.35),
              ),
            ),
          ),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  value ?? label,
                  style: TextStyle(
                    color: value == null
                        ? context.lw.textMuted.withValues(
                            alpha: enabled ? 1 : 0.6,
                          )
                        : context.lw.text,
                    fontSize: 17,
                  ),
                ),
              ),
              Icon(
                LucideIcons400.chevronDown,
                color: enabled
                    ? context.lw.text
                    : context.lw.textMuted.withValues(alpha: 0.6),
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _text(
    String field,
    TextEditingController controller,
    String label,
    int max,
  ) => Padding(
    padding: const EdgeInsets.only(bottom: 18),
    child: TextField(
      key: ValueKey('address-$field'),
      controller: controller,
      textCapitalization: TextCapitalization.words,
      // A little room past the limit, so a long paste is explained rather than cut.
      inputFormatters: [LengthLimitingTextInputFormatter(max + 20)],
      style: TextStyle(color: context.lw.text, fontSize: 17),
      decoration: InputDecoration(
        labelText: label,
        errorText: controller.text.trim().length > max
            ? 'Too long. Use at most $max characters.'
            : null,
        filled: false,
        labelStyle: TextStyle(color: context.lw.textMuted),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 18,
          vertical: 16,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: context.lw.textMuted),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: context.lwPrimary, width: 1.5),
        ),
      ),
    ),
  );
}

/// A searchable list in a bottom sheet; pops with the chosen option.
class AdminSearchSheet extends StatefulWidget {
  final String title;
  final String hint;
  final List<String> options;
  final String? selected;

  /// When set, the last row lets the person type a place that is not listed.
  final String? notListed;
  const AdminSearchSheet({
    super.key,
    required this.title,
    required this.hint,
    required this.options,
    required this.selected,
    this.notListed,
  });

  @override
  State<AdminSearchSheet> createState() => _AdminSearchSheetState();
}

class _AdminSearchSheetState extends State<AdminSearchSheet> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final query = _query.trim().toUpperCase();
    final matches = widget.options
        .where((option) => option.contains(query))
        .toList();
    final notListed = widget.notListed;
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.76,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
        child: Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    widget.title,
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              key: const ValueKey('sheet-search'),
              onChanged: (value) => setState(() => _query = value),
              style: TextStyle(color: context.lw.text, fontSize: 17),
              decoration: InputDecoration(
                hintText: widget.hint,
                hintStyle: TextStyle(color: context.lw.textMuted),
                prefixIcon: Icon(LucideIcons400.search, color: context.lw.text),
                filled: true,
                fillColor: context.lw.surfaceRaised,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: ListView.separated(
                itemCount: matches.length + (notListed == null ? 0 : 1),
                separatorBuilder: (_, _) =>
                    Divider(height: 1, color: context.lw.surfaceRaised),
                itemBuilder: (_, index) {
                  if (index == matches.length) {
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        LucideIcons400.pencil,
                        color: context.lw.brandGreenText,
                      ),
                      title: Text(
                        notListed!,
                        style: TextStyle(
                          color: context.lw.brandGreenText,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      onTap: () => Navigator.of(context).pop(_typeOwn),
                    );
                  }
                  final option = matches[index];
                  final chosen = option == widget.selected;
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      option,
                      style: TextStyle(
                        color: chosen
                            ? context.lw.brandGreenText
                            : context.lw.text,
                      ),
                    ),
                    trailing: chosen
                        ? Icon(
                            LucideIcons400.check,
                            color: context.lw.brandGreenText,
                          )
                        : null,
                    onTap: () => Navigator.of(context).pop(option),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Lets the person type a place name we do not have in the list.
class _TypeNameSheet extends StatefulWidget {
  final String title;
  final String noun;
  const _TypeNameSheet({required this.title, required this.noun});

  @override
  State<_TypeNameSheet> createState() => _TypeNameSheetState();
}

class _TypeNameSheetState extends State<_TypeNameSheet> {
  final _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _done() {
    final name = _name.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (name.length >= 2 && name.length <= placeNameMaxLength) {
      Navigator.of(context).pop(name.toUpperCase());
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          widget.title,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 22,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Type the name of your ${widget.noun}.',
          style: TextStyle(color: context.lw.textMuted, fontSize: 15),
        ),
        const SizedBox(height: 14),
        TextField(
          key: const ValueKey('type-name'),
          controller: _name,
          autofocus: true,
          textCapitalization: TextCapitalization.words,
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _done(),
          inputFormatters: [
            LengthLimitingTextInputFormatter(placeNameMaxLength + 20),
          ],
          style: TextStyle(color: context.lw.text, fontSize: 17),
          decoration: InputDecoration(
            labelText: widget.title,
            errorText: _name.text.trim().length > placeNameMaxLength
                ? 'Too long. Use at most $placeNameMaxLength characters.'
                : null,
            filled: false,
            labelStyle: TextStyle(color: context.lw.textMuted),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(color: context.lw.textMuted),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(color: context.lwPrimary, width: 1.5),
            ),
          ),
        ),
        const SizedBox(height: 18),
        PrimaryButton(
          label: 'Use this name',
          onPressed:
              _name.text.trim().length >= 2 &&
                  _name.text.trim().length <= placeNameMaxLength
              ? _done
              : null,
          disabledReason: _name.text.trim().length > placeNameMaxLength
              ? 'That name is too long.'
              : 'Type at least 2 letters.',
        ),
      ],
    ),
  );
}
