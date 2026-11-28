import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import 'code_screen.dart';

/// OB4 "Create your PIN" (step 3 of 3) and LI2 "Enter your PIN".
class PinScreen extends StatefulWidget {
  const PinScreen.create({
    super.key,
    required this.onBack,
    required this.onSubmit,
  }) : creating = true;

  const PinScreen.enter({
    super.key,
    required this.onBack,
    required this.onSubmit,
  }) : creating = false;

  final bool creating;
  final VoidCallback onBack;

  /// Returns false when the PIN was refused, which clears the dots.
  final Future<bool> Function(String pin) onSubmit;

  /// Shown when a new PIN is too easy to guess (the server refuses it too).
  static bool isWeak(String pin) =>
      pin.split('').toSet().length == 1 ||
      '0123456789'.contains(pin) ||
      '9876543210'.contains(pin);

  @override
  State<PinScreen> createState() => _PinScreenState();
}

class _PinScreenState extends State<PinScreen>
    with SingleTickerProviderStateMixin {
  String _pin = '';
  bool _busy = false;
  String? _error;
  late final _shake = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 360),
  );

  @override
  void dispose() {
    _shake.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final ok = await widget.onSubmit(_pin);
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) {
      HapticFeedback.heavyImpact();
      _shake.forward(from: 0);
      setState(() {
        _pin = '';
        _error = widget.creating
            ? 'That PIN is too easy to guess (like 1234 or 1111). Choose another.'
            : 'That PIN is not right. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return KeypadScaffold(
      onBack: widget.onBack,
      smallBack: true,
      step: widget.creating ? '3 of 3' : null,
      onDigit: (d) {
        if (_pin.length < 4) setState(() => _pin += d);
      },
      onDelete: () {
        if (_pin.isNotEmpty) {
          setState(() => _pin = _pin.substring(0, _pin.length - 1));
        }
      },
      button: LwButton(
        label: widget.creating ? 'Create account' : 'Log in',
        onPressed: _pin.length == 4 && !_busy ? _submit : null,
      ),
      body: Column(
        children: [
          Text(
            widget.creating ? 'Create your PIN' : 'Enter your PIN',
            textAlign: TextAlign.center,
            style: lwText(
              28,
              weight: FontWeight.w700,
              color: c.inkNavy,
              height: 1.3,
            ),
          ),
          const SizedBox(height: 16),
          Text(
            widget.creating
                ? 'You will use these 4 digits to sign in. Do not share them with anyone.'
                : 'Use the 4-digit PIN you set for LendWise.',
            textAlign: TextAlign.center,
            style: lwText(16, color: c.inkPurple, height: 1.3),
          ),
          const SizedBox(height: 34),
          AnimatedBuilder(
            animation: _shake,
            builder: (context, child) {
              final t = _shake.value;
              final dx = t == 0 ? 0.0 : 10 * (1 - t) * _wave(t);
              return Transform.translate(offset: Offset(dx, 0), child: child);
            },
            child: LwPinDots(filled: _pin.length),
          ),
          if (_error != null) ...[
            const SizedBox(height: 18),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: lwText(14, color: LwColors.coral),
            ),
          ],
        ],
      ),
    );
  }

  static double _wave(double t) {
    const cycles = 3;
    final x = (t * cycles * 2) % 2;
    return x < 1 ? x * 2 - 1 : 3 - x * 2;
  }
}
