import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/validation/form_rules.dart';
import '../../data/credit_api.dart';
import '../../logic/sign_in_flow.dart';
import '../../providers/app_state.dart';
import '../design/components.dart';
import '../design/keypad.dart';
import '../design/tokens.dart';
import 'auth_scaffold.dart';

enum _Step { nin, first, again }

/// Figma OB4 (create a PIN), LG2 (enter your PIN) and LG3/LG4 (reset it: confirm it is
/// you with your NIN, then a new PIN twice).
class PinPage extends StatefulWidget {
  final AppState appState;
  final SignInFlow flow;
  const PinPage({super.key, required this.appState, required this.flow});

  @override
  State<PinPage> createState() => _PinPageState();
}

class _PinPageState extends State<PinPage> {
  _Step _step = _Step.first;

  /// The new PIN, kept while the NIN is asked (only accounts with a verified ID need it).
  String _chosen = '';
  final _nin = TextEditingController();
  String _pin = '';
  String _first = '';
  bool _busy = false;
  bool _wrong = false;
  String? _error;

  PinMode get _mode => widget.flow.pinMode;

  @override
  void dispose() {
    _nin.dispose();
    super.dispose();
  }

  void _digit(String d) {
    if (_busy || _pin.length >= 4) return;
    setState(() {
      _pin += d;
      _wrong = false;
      _error = null;
    });
    if (_pin.length == 4) _complete();
  }

  void _delete() {
    if (_busy || _pin.isEmpty) return;
    setState(() => _pin = _pin.substring(0, _pin.length - 1));
  }

  void _fail(String message) => setState(() {
    _busy = false;
    _wrong = true;
    _error = message;
    _pin = '';
  });

  Future<void> _complete() async {
    if (_mode != PinMode.enter && _step == _Step.first) {
      final problem = pinProblem(_pin);
      if (problem != null) return _fail(problem);
      setState(() {
        _first = _pin;
        _pin = '';
        _step = _Step.again;
      });
      return;
    }
    if (_step == _Step.again && _pin != _first) {
      setState(() {
        _step = _Step.first;
        _first = '';
      });
      return _fail('The two PINs did not match. Start again.');
    }
    await _submit(_pin);
  }

  Future<void> _submit(String pin) async {
    setState(() => _busy = true);
    final state = widget.appState;
    final token = widget.flow.idToken!;
    try {
      if (_mode == PinMode.reset) {
        await state.resetPin(token, pin, _nin.text);
      } else {
        await state.signInWithPhone(token, pin);
      }
      if (!mounted) return;
      widget.flow.reset();
      context.go('/home');
    } on ApiException catch (error) {
      if (!mounted) return;
      // A verified ID is on file: its NIN guards against someone with a recycled SIM.
      if (_mode == PinMode.reset && error.code == 'identity_mismatch') {
        setState(() {
          _busy = false;
          _chosen = pin;
          _error = _nin.text.isEmpty
              ? null
              : 'That NIN does not match your account.';
          _step = _Step.nin;
        });
        return;
      }
      _fail(error.message);
    } catch (_) {
      if (mounted) _fail('Check your connection and try again.');
    }
  }

  void _forgot() {
    widget.flow.resetting = true;
    widget.flow.sms.send(widget.flow.number);
    context.go('/auth/code');
  }

  @override
  Widget build(BuildContext context) {
    if (_step == _Step.nin) return _ninStep();
    final (title, subtitle) = switch ((_mode, _step)) {
      (PinMode.enter, _) => (
        'Enter your PIN',
        'Welcome back. Enter your 4-digit PIN.',
      ),
      (_, _Step.again) => (
        'Enter it again',
        'Type the same 4 digits to confirm.',
      ),
      (PinMode.reset, _) => (
        'Choose a new PIN',
        'You will use these 4 digits to sign in.',
      ),
      _ => (
        'Create your PIN',
        'You will use these 4 digits to sign in. Do not share them with anyone.',
      ),
    };
    return AuthScaffold(
      title: title,
      subtitle: subtitle,
      onBack: () => context.pop(),
      bottom: LwKeypad(onDigit: _digit, onDelete: _delete),
      children: [
        const SizedBox(height: 8),
        LwPinDots(filled: _pin.length, error: _wrong),
        const SizedBox(height: 22),
        if (_busy)
          const Center(
            child: SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(
                strokeWidth: 2.4,
                color: Lw.green,
              ),
            ),
          ),
        if (_error != null)
          Text(
            _error!,
            textAlign: TextAlign.center,
            style: lwText(15, color: Lw.danger),
          ),
        if (_mode == PinMode.enter) ...[
          const SizedBox(height: 18),
          Center(
            child: TextButton(
              onPressed: _busy ? null : _forgot,
              child: Text(
                'Forgot PIN?',
                style: lwText(16, weight: FontWeight.w600, color: Lw.green),
              ),
            ),
          ),
        ],
      ],
    );
  }

  /// Figma LG3: only for an account with a verified ID. The SMS code alone could reach
  /// someone who got the number after you, so the NIN on your ID confirms it is you.
  Widget _ninStep() => AuthScaffold(
    title: 'Confirm it is you',
    subtitle: 'Your account has a verified ID. Enter the NIN printed on your National ID.',
    onBack: () => setState(() {
      _step = _Step.first;
      _first = '';
      _pin = '';
    }),
    bottom: SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
        child: LwButton(
          'Set my new PIN',
          busy: _busy,
          onPressed: ninValid(_nin.text) ? () => _submit(_chosen) : null,
        ),
      ),
    ),
    children: [
      TextField(
        key: const ValueKey('nin'),
        controller: _nin,
        autofocus: true,
        textCapitalization: TextCapitalization.characters,
        onChanged: (_) => setState(() => _error = null),
        style: lwText(18, color: Lw.text),
        decoration: InputDecoration(
          hintText: 'NIN, e.g. CM12345678ABCD',
          errorText: _error,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 20,
            vertical: 18,
          ),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
        ),
      ),
    ],
  );
}
