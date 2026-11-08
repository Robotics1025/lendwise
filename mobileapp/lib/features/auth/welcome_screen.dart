import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// Reads the position once; true or false for "in Uganda", null when it can't be read.
Future<bool?> locatedInUganda() async {
  try {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      return null;
    }
    final position = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.low,
        timeLimit: Duration(seconds: 15),
      ),
    );
    return position.latitude >= -1.6 &&
        position.latitude <= 4.3 &&
        position.longitude >= 29.5 &&
        position.longitude <= 35.1;
  } catch (_) {
    return null;
  }
}

class WelcomeScreen extends StatefulWidget {
  final AppState appState;
  final Future<bool?> Function() locate;
  const WelcomeScreen({
    super.key,
    required this.appState,
    this.locate = locatedInUganda,
  });

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  Future<void> _finish() async {
    await widget.appState.markWelcomeSeen();
    if (mounted) context.go('/dashboard/home');
  }

  Future<void> _askLocation() async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: context.lw.surface,
      isDismissible: false,
      isScrollControlled: true,
      enableDrag: false,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _LocationSheet(locate: widget.locate),
    );
    await _finish();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(22),
        child: Column(
          children: [
            const SizedBox(height: 24),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.verified, color: context.lw.brandGreenText),
                const SizedBox(width: 10),
                Text(
                  'Phone registered',
                  style: TextStyle(color: context.lw.text, fontSize: 18),
                ),
              ],
            ),
            Expanded(
              child: Center(
                child: Text(
                  'Welcome to LendWise',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 36,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
            PrimaryButton(label: 'Continue', onPressed: _askLocation),
          ],
        ),
      ),
    ),
  );
}

class _LocationSheet extends StatefulWidget {
  final Future<bool?> Function() locate;
  const _LocationSheet({required this.locate});

  @override
  State<_LocationSheet> createState() => _LocationSheetState();
}

class _LocationSheetState extends State<_LocationSheet> {
  bool _busy = false;
  bool _outside = false;

  Future<void> _allow() async {
    setState(() => _busy = true);
    final inUganda = await widget.locate();
    if (!mounted) return;
    if (inUganda == false) {
      setState(() {
        _busy = false;
        _outside = true;
      });
    } else {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) => SafeArea(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.location_on_outlined, size: 72, color: context.lwPrimary),
          const SizedBox(height: 16),
          Text(
            _outside ? 'You seem to be outside Uganda' : 'Location permission',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 24,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            _outside
                ? 'LendWise lends in Uganda only. You can look around, but you need to be in Uganda to borrow.'
                : 'LendWise operates in Uganda. To confirm you are in a supported area we need access to your location. You can revoke this permission at any time.',
            textAlign: TextAlign.center,
            style: TextStyle(color: context.lw.text, fontSize: 17, height: 1.4),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: context.lw.surfaceRaised,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                Icon(Icons.shield_outlined, color: context.lw.text),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Checked on this phone only. We do not save your location.',
                    style: TextStyle(color: context.lw.textMuted),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          PrimaryButton(
            label: _outside ? 'Continue' : 'Allow',
            busy: _busy,
            onPressed: _outside ? () => Navigator.of(context).pop() : _allow,
          ),
        ],
      ),
    ),
  );
}
