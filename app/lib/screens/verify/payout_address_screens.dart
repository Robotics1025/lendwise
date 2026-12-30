import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/admin_units.dart';
import '../../data/mobile_money.dart';
import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import 'id_details_screen.dart';

/// MTN's yellow tile from the Figma "Logo/MTN" component.
class MtnLogo extends StatelessWidget {
  const MtnLogo({super.key, this.width = 51.2});

  final double width;

  @override
  Widget build(BuildContext context) {
    final s = width / 51.2;
    return Container(
      width: width,
      height: 32 * s,
      decoration: BoxDecoration(
        color: const Color(0xFFFFCC05),
        borderRadius: BorderRadius.circular(8 * s),
      ),
      padding: EdgeInsets.fromLTRB(4 * s, 5.2 * s, 4 * s, 5.2 * s),
      child: LwSvg('mtn_mark', width: 43.2 * s, height: 21.6 * s),
    );
  }
}

/// Official Airtel vector logo badge on a clean white tile.
class AirtelLogo extends StatelessWidget {
  const AirtelLogo({super.key, this.width = 51.2});

  final double width;

  @override
  Widget build(BuildContext context) {
    final s = width / 51.2;
    return Container(
      width: width,
      height: 32 * s,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8 * s),
        border: Border.all(color: const Color(0xFFE7DCEB), width: 1),
      ),
      padding: EdgeInsets.symmetric(horizontal: 6 * s, vertical: 3 * s),
      child: SvgPicture.asset('assets/networks/airtel.svg', fit: BoxFit.contain),
    );
  }
}

/// K6 "Where should we send your loans?".
class PayoutNumberScreen extends StatefulWidget {
  const PayoutNumberScreen({
    super.key,
    required this.phone,
    required this.fullName,
    required this.onBack,
    required this.onContinue,
  });

  /// +256 form.
  final String phone;
  final String fullName;
  final VoidCallback onBack;
  final VoidCallback onContinue;

  @override
  State<PayoutNumberScreen> createState() => _PayoutNumberScreenState();
}

class _PayoutNumberScreenState extends State<PayoutNumberScreen> {
  bool _true = false;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final network = networkOf(widget.phone);
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            StepHeader(
              title: 'Verify your ID',
              step: 4,
              onBack: widget.onBack,
              backdrop: false,
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 4, 24, 16),
                children: [
                  const StepProgress(done: 5),
                  const SizedBox(height: 12),
                  Text(
                    'Where should we send your loans?',
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Payouts go to the number you signed in with, in your own name.',
                    style: lwText(15, color: purple, height: 1.3),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: context.c(0xF0E6F5),
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(
                        color: const Color(0xFF7832A1),
                        width: 2,
                      ),
                    ),
                    child: Row(
                      children: [
                        if (network == MobileNetwork.airtel)
                          const AirtelLogo()
                        else
                          const MtnLogo(),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                displayMsisdn(widget.phone),
                                style: lwText(
                                  17,
                                  weight: FontWeight.w700,
                                  color: c.ink,
                                  height: 1.3,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${widget.fullName} · ${network == null ? 'Mobile money' : network.label}',
                                style: lwText(13, color: purple, height: 1.3),
                              ),
                            ],
                          ),
                        ),
                        LwSvg('check_22', width: 22, height: 22, color: purple),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Semantics(
                    checked: _true,
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => setState(() => _true = !_true),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 160),
                              width: 24,
                              height: 24,
                              decoration: BoxDecoration(
                                color: _true
                                    ? const Color(0xFF7832A1)
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(7),
                                border: _true
                                    ? null
                                    : Border.all(color: c.inkHint, width: 1.5),
                              ),
                              alignment: Alignment.center,
                              child: _true
                                  ? const LwSvg(
                                      'tick_white',
                                      width: 15,
                                      height: 15,
                                    )
                                  : null,
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Text(
                                'The information I have given is true and accurate.',
                                style: lwText(
                                  15,
                                  weight: FontWeight.w500,
                                  color: c.ink,
                                  height: 1.3,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
              child: LwButton(
                label: 'Continue',
                height: 56,
                fontSize: 17,
                onPressed: _true ? widget.onContinue : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class HomeAddress {
  String? district;
  String? county;
  String? subCounty;
  String village = '';

  /// The map pin from "Use my current location", with its accuracy in metres.
  double? latitude;
  double? longitude;
  double? accuracy;

  bool get pinned => latitude != null && longitude != null;

  bool get complete =>
      district != null && subCounty != null && village.trim().isNotEmpty;
}

/// K7 "Enter your current home address".
class HomeAddressScreen extends StatefulWidget {
  const HomeAddressScreen({
    super.key,
    required this.address,
    required this.onBack,
    required this.onContinue,
  });

  final HomeAddress address;
  final VoidCallback onBack;
  final VoidCallback onContinue;

  @override
  State<HomeAddressScreen> createState() => _HomeAddressScreenState();
}

class _HomeAddressScreenState extends State<HomeAddressScreen> {
  AdminUnits? _units;
  bool _locating = false;
  String? _locationError;
  late final _village = TextEditingController(text: widget.address.village);

  HomeAddress get a => widget.address;

  @override
  void initState() {
    super.initState();
    AdminUnits.bundled().then((u) {
      if (mounted) setState(() => _units = u);
    });
  }

  @override
  void dispose() {
    _village.dispose();
    super.dispose();
  }

  List<String> get _districts => _units?.districts ?? const [];

  /// Sub counties of the district across all its counties, with their county.
  List<(String county, String subCounty)> get _subCounties {
    final u = _units;
    if (u == null || a.district == null) return const [];
    return [
      for (final county in u.counties(a.district))
        for (final sc in u.subCounties(a.district, county)) (county, sc),
    ]..sort((x, y) => x.$2.compareTo(y.$2));
  }

  Future<void> _useLocation() async {
    setState(() {
      _locating = true;
      _locationError = null;
    });
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw Exception('permission');
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );
      // The pin is saved even when the address lookup finds nothing.
      setState(() {
        a.latitude = pos.latitude;
        a.longitude = pos.longitude;
        a.accuracy = pos.accuracy;
      });
      final marks = await Geocoding().placemarkFromCoordinates(
        pos.latitude,
        pos.longitude,
      );
      // Every result the phone returns is a clue; keep the most complete match.
      var best = const AddressGuess();
      int score(AddressGuess g) =>
          [g.district, g.county, g.subCounty, g.parish].whereType<String>().length;
      for (final m in marks) {
        for (final small in {m.subLocality, m.thoroughfare, m.name}) {
          final g = _units!.matchPlace(
            PlaceHint(
              administrativeArea: m.administrativeArea,
              subAdministrativeArea: m.subAdministrativeArea,
              locality: m.locality,
              subLocality: small,
            ),
          );
          if (score(g) > score(best)) best = g;
        }
      }
      // The village is the smallest place name the phone gives, else the parish.
      final village = [
        for (final m in marks) ...[m.subLocality, m.thoroughfare, m.name],
        best.parish,
      ].whereType<String>().map((s) => s.trim()).firstWhere(
            (s) => s.isNotEmpty && !RegExp(r'^[0-9A-Z]{4}\+[0-9A-Z]{2,}').hasMatch(s),
            orElse: () => '',
          );
      setState(() {
        a.district = best.district ?? a.district;
        a.county = best.county ?? a.county;
        a.subCounty = best.subCounty ?? a.subCounty;
        if (a.village.isEmpty && village.isNotEmpty) {
          a.village = village;
          _village.text = a.village;
        }
      });
      if (best.district == null && mounted) {
        setState(() => _locationError =
            'Your pin is saved, but we could not match the district. Choose it below.');
      }
    } catch (_) {
      setState(
        () => _locationError =
            'We could not find your location. Choose it below.',
      );
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<String?> _pick(String title, List<String> options) =>
      showLwSheet<String>(context, (ctx) {
        final c = ctx.lw;
        return SizedBox(
          height: MediaQuery.sizeOf(ctx).height * 0.6,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(22, 17, 22, 8),
                child: Text(
                  title,
                  style: lwText(22, weight: FontWeight.w700, color: c.ink),
                ),
              ),
              Expanded(
                child: ListView.builder(
                  itemCount: options.length,
                  itemBuilder: (_, i) => ListTile(
                    title: Text(
                      _title(options[i]),
                      style: lwText(16, weight: FontWeight.w500, color: c.ink),
                    ),
                    onTap: () => Navigator.of(ctx).pop(options[i]),
                  ),
                ),
              ),
            ],
          ),
        );
      });

  static String _title(String upper) => upper
      .toLowerCase()
      .split(' ')
      .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
      .join(' ');

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final border = context.c(0xE4E9E6);
    Widget label(String t) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Text(
        t,
        style: lwText(14, weight: FontWeight.w600, color: c.ink, height: 1.3),
      ),
    );
    Widget dropdown(String? value, String hint, VoidCallback? onTap) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 54),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: border, width: 1.5),
          ),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  value == null ? hint : _title(value),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: lwText(
                    16,
                    weight: FontWeight.w500,
                    color: value == null ? purple : c.ink,
                    height: 1.3,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              LwSvg('chev_down_20', width: 20, height: 20, color: purple),
            ],
          ),
        ),
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            StepHeader(
              title: 'Your National ID',
              step: 5,
              onBack: widget.onBack,
              backdrop: false,
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 4, 24, 16),
                children: [
                  const StepProgress(done: 6),
                  const SizedBox(height: 12),
                  Text(
                    'Enter your current home address',
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 12),
                  LwPressable(
                    onTap: _units == null || _locating ? null : _useLocation,
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 56),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: context.c(0xF0E6F5),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Row(
                        children: [
                          LwSvg(
                            'icon_pin',
                            width: 22,
                            height: 22,
                            color: purple,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              _locating
                                  ? 'Finding you…'
                                  : 'Use my current location',
                              style: lwText(
                                16,
                                weight: FontWeight.w600,
                                color: c.ink,
                                height: 1.3,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (a.pinned) ...[
                    const SizedBox(height: 10),
                    _PinCard(address: a),
                  ],
                  const SizedBox(height: 12),
                  Text(
                    _locationError ??
                        (a.pinned
                            ? 'Your home pin is saved with your address.'
                            : 'We save your pin and use it to fill in this form.'),
                    style: lwText(
                      13,
                      color: _locationError == null ? purple : LwColors.coral,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 12),
                  label('District'),
                  dropdown(a.district, 'Choose district', () async {
                    final v = await _pick('District', _districts);
                    if (v != null && v != a.district) {
                      setState(() {
                        a.district = v;
                        a.county = null;
                        a.subCounty = null;
                      });
                    }
                  }),
                  label('Sub county'),
                  dropdown(
                    a.subCounty,
                    'Choose sub county',
                    a.district == null
                        ? null
                        : () async {
                            final list = _subCounties;
                            final v = await _pick('Sub county', [
                              for (final x in list) x.$2,
                            ]);
                            if (v != null) {
                              setState(() {
                                a.subCounty = v;
                                a.county = list.firstWhere((x) => x.$2 == v).$1;
                              });
                            }
                          },
                  ),
                  label('Village'),
                  Container(
                    constraints: const BoxConstraints(minHeight: 54),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: border, width: 1.5),
                    ),
                    alignment: Alignment.centerLeft,
                    child: TextField(
                      controller: _village,
                      textCapitalization: TextCapitalization.words,
                      onChanged: (v) => setState(() => a.village = v),
                      style: lwText(
                        16,
                        weight: FontWeight.w500,
                        color: c.ink,
                        height: 1.3,
                      ),
                      cursorColor: c.ink,
                      decoration: InputDecoration(
                        isCollapsed: true,
                        border: InputBorder.none,
                        hintText: 'Your village',
                        hintStyle: lwText(
                          16,
                          weight: FontWeight.w500,
                          color: purple,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
              child: LwButton(
                label: 'Continue',
                height: 56,
                fontSize: 17,
                onPressed: a.complete ? widget.onContinue : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The saved home pin: coordinates, accuracy and a link to see it on a map.
class _PinCard extends StatelessWidget {
  const _PinCard({required this.address});

  final HomeAddress address;

  @override
  Widget build(BuildContext context) {
    final purple = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1);
    final lat = address.latitude!, lng = address.longitude!;
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      decoration: BoxDecoration(
        color: context.lw.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.c(0xE4DCE8)),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: context.c(0xF0E6F5), shape: BoxShape.circle),
            alignment: Alignment.center,
            child: LwSvg('icon_pin', width: 20, height: 20, color: purple),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Home pin saved',
                    style: lwText(15, weight: FontWeight.w700, color: context.lw.ink)),
                const SizedBox(height: 2),
                Text(
                  '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}'
                  '${address.accuracy == null ? '' : ' · within ${address.accuracy!.round()} m'}',
                  style: lwText(12, color: context.lw.inkSoft),
                ),
              ],
            ),
          ),
          TextButton(
            onPressed: () => launchUrl(
              Uri.parse('https://www.google.com/maps/search/?api=1&query=$lat,$lng'),
              mode: LaunchMode.externalApplication,
            ),
            child: Text('View map',
                style: lwText(13, weight: FontWeight.w700, color: purple)),
          ),
        ],
      ),
    );
  }
}
