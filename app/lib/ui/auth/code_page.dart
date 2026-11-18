import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../data/credit_api.dart';
import '../../logic/sign_in_flow.dart';
import '../../providers/app_state.dart';
import '../design/keypad.dart';
import '../design/tokens.dart';
import 'auth_scaffold.dart';

/// Figma OB3: the six-digit SMS code on the app's own number pad, with a resend timer.
class CodePage extends StatefulWidget {
  final AppState appState;
  final SignInFlow flow;

  /// Android read the SMS by itself: skip straight to the PIN.
  final bool alreadyVerified;
  const CodePage({
    super.key,
    required this.appState,
    required this.flow,
    this.alreadyVerified = false,
  });

  @override
  State<CodePage> createState() => _CodePageState();
}

class _CodePageState extends State<CodePage> {
  static const _resend = 60;
  String _code = '';
  bool _busy = false;
  bool _wrong = false;
  String? _error;
  int _wait = _resend;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _listen();
    _startTimer();
    final token = widget.flow.idToken;
    if (widget.alreadyVerified && token != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _proof(token));
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _listen() => widget.flow.listen(
    proof: _proof,
    sent: () {
      if (mounted) setState(_startTimer);
    },
    error: (message) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _wrong = true;
        _error = message;
        _code = '';
      });
    },
  );

  void _startTimer() {
    _timer?.cancel();
    _wait = _resend;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _wait--);
      if (_wait <= 0) timer.cancel();
    });
  }

  Future<void> _proof(String token) async {
    final flow = widget.flow..idToken = token;
    setState(() => _busy = true);
    try {
      final pinSet = await widget.appState.phonePinSet(token);
      if (!mounted) return;
      flow.pinMode = flow.resetting
          ? PinMode.reset
          : pinSet
          ? PinMode.enter
          : PinMode.create;
      setState(() => _busy = false);
      context.push('/auth/pin');
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = error.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Check your connection and try again.';
        });
      }
    }
  }

  void _digit(String digit) {
    if (_busy || _code.length >= 6) return;
    setState(() {
      _code += digit;
      _wrong = false;
      _error = null;
    });
    if (_code.length == 6) {
      setState(() => _busy = true);
      widget.flow.sms.confirm(_code);
    }
  }

  void _delete() {
    if (_busy || _code.isEmpty) return;
    setState(() {
      _code = _code.substring(0, _code.length - 1);
      _wrong = false;
    });
  }

  void _resendCode() {
    if (_wait > 0) return;
    setState(() {
      _error = null;
      _code = '';
    });
    widget.flow.sms.send(widget.flow.number);
  }

  @override
  Widget build(BuildContext context) {
    final typed = widget.flow.typed.replaceAll(' ', '');
    final shown = typed.length == 10
        ? '${typed.substring(0, 3)}-${typed.substring(3, 6)}-${typed.substring(6)}'
        : typed;
    final timer = '00:${_wait.toString().padLeft(2, '0')}';
    return AuthScaffold(
      title: 'Confirm your phone',
      subtitle: 'Enter the code sent to $shown',
      onBack: () => context.pop(),
      bottom: LwKeypad(onDigit: _digit, onDelete: _delete),
      children: [
        LwCodeBoxes(code: _code, error: _wrong),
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
          )
        else
          Center(
            child: GestureDetector(
              onTap: _resendCode,
              child: Text.rich(
                TextSpan(
                  style: lwText(
                    15,
                    color: const Color(0xFF5F6B76),
                    height: 1.35,
                  ),
                  children: [
                    const TextSpan(text: "Didn't get the SMS? "),
                    TextSpan(
                      text: _wait > 0 ? 'Resend ($timer)' : 'Resend now',
                      style: const TextStyle(
                        color: Lw.text,
                        decoration: TextDecoration.underline,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        if (_error != null) ...[
          const SizedBox(height: 14),
          Text(
            _error!,
            textAlign: TextAlign.center,
            style: lwText(15, color: Lw.danger),
          ),
        ],
      ],
    );
  }
}
