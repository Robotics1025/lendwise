import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/biometric.dart';
import '../../providers/app_state.dart';
import '../auth/sms_code.dart';
import '../loan_application/scam_safety_sheet.dart';
import 'settings_screen.dart';

class SecurityScreen extends StatefulWidget {
  final AppState appState;
  const SecurityScreen({super.key, required this.appState});

  @override
  State<SecurityScreen> createState() => _SecurityScreenState();
}

class _SecurityScreenState extends State<SecurityScreen> {
  bool _biometric = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.appState.biometricEnabled.then((value) {
      if (mounted) setState(() => _biometric = value);
    });
  }

  Future<void> _toggleBiometric() async {
    setState(() => _error = null);
    final state = widget.appState;
    if (_biometric) {
      await state.setBiometricEnabled(false);
      if (mounted) setState(() => _biometric = false);
      return;
    }
    if (!await confirmBiometric('Turn on biometric login for LendWise')) {
      if (mounted) {
        setState(
          () => _error = "We couldn't confirm your face or fingerprint.",
        );
      }
      return;
    }
    await state.setBiometricEnabled(true);
    if (mounted) setState(() => _biometric = true);
  }

  @override
  Widget build(BuildContext context) => SettingsPage(
    title: 'Login & Security',
    children: [
      SettingsSection(
        title: 'Change PIN code',
        body: 'Change the PIN code used to log in to your account.',
        action: 'Change',
        onPressed: () => showBlurSheet<void>(
          context,
          builder: (_) => _ChangePinSheet(appState: widget.appState),
        ),
      ),
      Divider(height: 48, color: context.lw.surfaceRaised),
      SettingsSection(
        title: 'Login using biometric',
        body: 'Use face or fingerprint when you open the app, for quick access and extra security.',
        action: _biometric ? 'Disable' : 'Enable',
        active: _biometric,
        onPressed: _toggleBiometric,
      ),
      Divider(height: 48, color: context.lw.surfaceRaised),
      SettingsSection(
        title: 'Stay safe from scams',
        body: 'Four rules that keep your PIN, your money and your account safe.',
        action: 'Read',
        onPressed: () => showScamSafetySheet(context),
      ),
      ErrorLine(_error),
    ],
  );
}

class _ChangePinSheet extends StatefulWidget {
  final AppState appState;
  const _ChangePinSheet({required this.appState});

  @override
  State<_ChangePinSheet> createState() => _ChangePinSheetState();
}

class _ChangePinSheetState extends State<_ChangePinSheet> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  bool _busy = false;
  bool _done = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    super.dispose();
  }

  /// Shown under the new PIN once all 4 digits are in.
  String? get _nextProblem =>
      _next.text.length < 4 ? null : newPinProblem(_current.text, _next.text);

  String? get _reason {
    if (_current.text.length != 4) return 'Enter your current 4-digit PIN.';
    if (_next.text.length != 4) return 'Enter a new 4-digit PIN.';
    return _nextProblem;
  }

  Future<void> _save() async {
    final problem = newPinProblem(_current.text, _next.text);
    if (problem != null) return setState(() => _error = problem);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.appState.changePin(_current.text, _next.text);
      if (mounted) setState(() => _done = true);
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(22),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          _done ? 'Your PIN was changed' : 'Change PIN code',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 20,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 18),
        if (!_done) ...[
          PillField(
            controller: _current,
            hint: 'Current PIN',
            keyboardType: TextInputType.number,
            obscure: true,
            maxLength: 4,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) => setState(() => _error = null),
          ),
          const SizedBox(height: 16),
          PillField(
            controller: _next,
            hint: 'New PIN',
            keyboardType: TextInputType.number,
            obscure: true,
            maxLength: 4,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            errorText: _nextProblem,
            onChanged: (_) => setState(() => _error = null),
          ),
          ErrorLine(_error),
          const SizedBox(height: 18),
        ],
        PrimaryButton(
          label: _done ? 'Done' : 'Save',
          busy: _busy,
          onPressed: _done
              ? () => Navigator.of(context).pop()
              : _reason == null
              ? _save
              : null,
          disabledReason: _done ? null : _reason,
        ),
      ],
    ),
  );
}
