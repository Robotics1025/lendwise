import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/auth_flow.dart';

/// Layout shared by OB3 (SMS code), OB4 (create PIN) and LI2 (enter PIN):
/// back arrow, optional step label, centred title block, the action button
/// 18 px above the lilac number pad.
class KeypadScaffold extends StatelessWidget {
  const KeypadScaffold({
    super.key,
    required this.onBack,
    required this.smallBack,
    required this.step,
    required this.body,
    required this.button,
    required this.onDigit,
    required this.onDelete,
  });

  final VoidCallback onBack;
  final bool smallBack;
  final String? step;
  final Widget body;
  final Widget button;
  final ValueChanged<String> onDigit;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final top = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: context.isDark
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: c.page,
        body: Column(
          children: [
            SizedBox(
              height: top + 58,
              child: Stack(
                children: [
                  Positioned(
                    top: smallBack ? top - 2 : top - 1,
                    left: smallBack ? 11 : 11,
                    child: smallBack
                        ? LwBackSmall(onTap: onBack)
                        : LwBackArrow(onTap: onBack),
                  ),
                  if (step != null)
                    Positioned(
                      top: top + 12,
                      left: 0,
                      right: 0,
                      child: LwStepLabel(step!),
                    ),
                ],
              ),
            ),
            Expanded(
              // Short phones: the text scrolls above the keypad instead of overflowing.
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: body,
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 18),
              child: button,
            ),
            LwNumberPad(onDigit: onDigit, onDelete: onDelete),
          ],
        ),
      ),
    );
  }
}

/// OB3 "Verify your phone" and OB3b "code entered".
class CodeScreen extends StatefulWidget {
  const CodeScreen({
    super.key,
    required this.flow,
    required this.onBack,
    required this.onVerified,
  });

  final AuthFlow flow;
  final VoidCallback onBack;
  final VoidCallback onVerified;

  @override
  State<CodeScreen> createState() => _CodeScreenState();
}

class _CodeScreenState extends State<CodeScreen> {
  String _code = '';
  int _seconds = 57;
  Timer? _timer;
  bool _busy = false;
  String? _error;
  late final _resend = TapGestureRecognizer()..onTap = _resendCode;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  void _startTimer() {
    _timer?.cancel();
    _seconds = 60;
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      setState(() => _seconds = (_seconds - 1).clamp(0, 60));
      if (_seconds == 0) t.cancel();
    });
  }

  Future<void> _resendCode() async {
    if (_seconds > 0) return;
    try {
      await widget.flow.gateway.sendCode(widget.flow.phone);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
      return;
    }
    if (mounted) setState(_startTimer);
  }

  @override
  void dispose() {
    _timer?.cancel();
    _resend.dispose();
    super.dispose();
  }

  Future<void> _verify() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    bool ok;
    try {
      ok = await widget.flow.gateway.verifyCode(widget.flow.phone, _code);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = '$e';
      });
      return;
    }
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      widget.flow.code = _code;
      widget.onVerified();
    } else {
      HapticFeedback.heavyImpact();
      setState(() {
        _error = 'That code is not right. Check the SMS and try again.';
        _code = '';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final mm = (_seconds ~/ 60).toString().padLeft(2, '0');
    final ss = (_seconds % 60).toString().padLeft(2, '0');
    return KeypadScaffold(
      onBack: widget.onBack,
      smallBack: false,
      step: '2 of 3',
      onDigit: (d) {
        if (_code.length < 6) setState(() => _code += d);
      },
      onDelete: () {
        if (_code.isNotEmpty) {
          setState(() => _code = _code.substring(0, _code.length - 1));
        }
      },
      button: LwButton(
        label: _busy ? 'Checking…' : 'Verify code',
        onPressed: _code.length == 6 && !_busy ? _verify : null,
      ),
      body: Column(
        children: [
          Text(
            'Verify your phone',
            textAlign: TextAlign.center,
            style: lwText(
              28,
              weight: FontWeight.w700,
              color: c.ink,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            'Enter the code we sent to +256 ${widget.flow.spaced}.',
            textAlign: TextAlign.center,
            style: lwText(16, color: c.inkSoft, height: 1.35),
          ),
          const SizedBox(height: 18),
          LwCodeBoxes(code: _code),
          const SizedBox(height: 26),
          LayoutBuilder(
            builder: (context, box) {
              final span = TextSpan(
                style: lwText(
                  15,
                  color: context.isDark ? c.inkSoft : const Color(0xFF5F6B76),
                  height: 1.35,
                ),
                children: [
                  const TextSpan(text: "Didn't get the SMS? "),
                  TextSpan(
                    text: _seconds > 0 ? 'Resend ($mm:$ss)' : 'Resend',
                    recognizer: _resend,
                    style: TextStyle(
                      color: c.resendInk,
                      decoration: TextDecoration.underline,
                      decorationColor: c.resendInk,
                    ),
                  ),
                ],
              );
              final tp = TextPainter(
                text: span,
                textDirection: Directionality.of(context),
                textScaler: MediaQuery.textScalerOf(context),
                maxLines: 1,
              )..layout(maxWidth: box.maxWidth);
              return Text.rich(
                span,
                textAlign: tp.didExceedMaxLines ? TextAlign.center : null,
              );
            },
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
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
}
