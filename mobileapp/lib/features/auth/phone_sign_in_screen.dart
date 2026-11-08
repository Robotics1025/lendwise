import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/phone_auth.dart';
import '../../providers/app_state.dart';
import 'sms_code.dart';

const _codeLength = 6;
const _resendSeconds = 60;

/// Sign-up and sign-in are the same: a phone number, then the code sent to it by SMS.
class PhoneSignInScreen extends StatefulWidget {
  final AppState appState;
  final PhoneAuthentication? phoneAuthentication;
  const PhoneSignInScreen({
    super.key,
    required this.appState,
    this.phoneAuthentication,
  });

  @override
  State<PhoneSignInScreen> createState() => _PhoneSignInScreenState();
}

class _PhoneSignInScreenState extends State<PhoneSignInScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  late final SmsCode _sms = SmsCode(
    phone: widget.phoneAuthentication ?? defaultPhoneAuthentication(),
    onSent: _codeArrived,
    onProof: _finish,
    onError: _fail,
  );
  Timer? _timer;
  int _wait = 0;
  bool _codeSent = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  String? get _number => internationalPhone(_phone.text);

  void _codeArrived() {
    if (!mounted) return;
    _timer?.cancel();
    setState(() {
      _busy = false;
      _codeSent = true;
      _wait = _resendSeconds;
    });
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _wait--);
      if (_wait <= 0) timer.cancel();
    });
  }

  void _fail(String message) {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = message;
      _code.clear();
    });
  }

  void _send() {
    final number = _number;
    if (number == null || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    _sms.send(number);
  }

  void _codeChanged(String code) {
    setState(() => _error = null);
    if (code.length == _codeLength && !_busy) {
      setState(() => _busy = true);
      _sms.confirm(code);
    }
  }

  Future<void> _finish(String idToken) async {
    try {
      await widget.appState.signInWithPhone(idToken);
      final seen = await widget.appState.welcomeSeen;
      if (mounted) context.go(seen ? '/dashboard/home' : '/auth/welcome');
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  void _back() {
    if (_codeSent) {
      _timer?.cancel();
      setState(() {
        _codeSent = false;
        _error = null;
        _code.clear();
      });
    } else if (context.canPop()) {
      context.pop();
    } else {
      context.go('/auth/start');
    }
  }

  BoxDecoration _box({bool active = false, double radius = 8}) => BoxDecoration(
    border: Border.all(
      color: active ? context.lwPrimary : context.lw.textMuted,
      width: active ? 2 : 1,
    ),
    borderRadius: BorderRadius.circular(radius),
  );

  Widget _heading(String title, String body) => Column(
    children: [
      Text(
        title,
        textAlign: TextAlign.center,
        style: GoogleFonts.poppins(
          color: context.lw.text,
          fontSize: 26,
          fontWeight: FontWeight.w600,
        ),
      ),
      const SizedBox(height: 12),
      Text(
        body,
        textAlign: TextAlign.center,
        style: TextStyle(color: context.lw.text, fontSize: 17),
      ),
      const SizedBox(height: 32),
    ],
  );

  Future<void> _askReferral() async {
    final field = TextEditingController(text: widget.appState.referralCode);
    final code = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.lw.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(
          22,
          24,
          22,
          22 + MediaQuery.viewInsetsOf(sheet).bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Add your referral code',
              style: TextStyle(
                color: context.lw.text,
                fontSize: 20,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 18),
            PillField(controller: field, hint: 'Referral code', maxLength: 32),
            const SizedBox(height: 18),
            PrimaryButton(
              label: 'Save',
              onPressed: () => Navigator.of(sheet).pop(field.text.trim()),
            ),
          ],
        ),
      ),
    );
    if (code == null) return;
    if (code.isNotEmpty && !RegExp(r'^[A-Za-z0-9-]{3,32}$').hasMatch(code)) {
      return _fail('A referral code has 3 to 32 letters, digits or hyphens.');
    }
    setState(() {
      _error = null;
      widget.appState.referralCode = code.toUpperCase();
    });
  }

  Widget _referralCard() {
    final code = widget.appState.referralCode;
    return CustomPaint(
      painter: _DashedBorderPainter(context.lw.textMuted),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: _askReferral,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              CircleAvatar(
                backgroundColor: context.lw.surfaceRaised,
                child: Icon(
                  Icons.card_giftcard_outlined,
                  color: context.lw.text,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Have a referral code?',
                      style: TextStyle(color: context.lw.text, fontSize: 17),
                    ),
                    Text(
                      code.isEmpty ? 'Add it here' : code,
                      style: TextStyle(
                        color: context.lw.textMuted,
                        fontSize: 16,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: context.lw.text),
            ],
          ),
        ),
      ),
    );
  }

  Widget _marketingConsent() {
    void toggle() => setState(
      () => widget.appState.marketingOptIn = !widget.appState.marketingOptIn,
    );
    return InkWell(
      onTap: toggle,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox.square(
              dimension: 26,
              child: Checkbox(
                value: widget.appState.marketingOptIn,
                onChanged: (_) => toggle(),
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                visualDensity: VisualDensity.compact,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(7),
                ),
                side: BorderSide(color: context.lw.brandMint, width: 1.5),
                fillColor: WidgetStateProperty.all(
                  context.lw.brandMint.withValues(alpha: 0.14),
                ),
                checkColor: context.lw.brandMint,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'I agree to receive personalized marketing and promotional communications from LendWise.',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 15,
                  height: 1.4,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _numberStep() => Column(
    children: [
      Expanded(
        child: ListView(
          children: [
            _heading(
              'Enter your phone number',
              "You'll receive a one-time code via SMS.",
            ),
            Row(
              children: [
                Container(
                  height: 62,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  alignment: Alignment.center,
                  decoration: _box(radius: 34),
                  child: Text(
                    '🇺🇬  +256',
                    style: TextStyle(color: context.lw.text, fontSize: 18),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _phone,
                    keyboardType: TextInputType.phone,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [
                      AutofillHints.telephoneNumberNational,
                    ],
                    inputFormatters: [UgandaNumberFormatter()],
                    onChanged: (_) => setState(() => _error = null),
                    onSubmitted: (_) => _send(),
                    style: TextStyle(color: context.lw.text, fontSize: 18),
                    decoration: InputDecoration(
                      hintText: '0XX-XXX-XXXX',
                      filled: false,
                      hintStyle: TextStyle(color: context.lw.textMuted),
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 20,
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(34),
                        borderSide: BorderSide(color: context.lw.textMuted),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(34),
                        borderSide: BorderSide(
                          color: context.lwPrimary,
                          width: 2,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            _referralCard(),
            ErrorLine(_error),
          ],
        ),
      ),
      _marketingConsent(),
      const SizedBox(height: 10),
      PrimaryButton(
        label: 'Continue',
        busy: _busy,
        onPressed: _number == null ? null : _send,
      ),
      const SizedBox(height: 12),
      Text.rich(
        TextSpan(
          style: TextStyle(color: context.lw.text, fontSize: 15, height: 1.4),
          children: const [
            TextSpan(text: "By registering you agree to LendWise's "),
            TextSpan(
              text: 'Terms of Service',
              style: TextStyle(decoration: TextDecoration.underline),
            ),
            TextSpan(text: ' and '),
            TextSpan(
              text: 'Privacy Policy',
              style: TextStyle(decoration: TextDecoration.underline),
            ),
            TextSpan(text: '.'),
          ],
        ),
        textAlign: TextAlign.center,
      ),
    ],
  );

  Widget _digit(int index) {
    final code = _code.text;
    return Container(
      width: 46,
      height: 62,
      alignment: Alignment.center,
      decoration: _box(active: index == code.length),
      child: Text(
        index < code.length ? code[index] : '',
        style: TextStyle(
          color: context.lw.text,
          fontSize: 24,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Widget _codeStep() => ListView(
    children: [
      _heading(
        'Confirm your phone',
        fakeSmsEnabled
            ? 'Test mode: no SMS was sent. Use $fakeSmsCode.'
            : 'Enter the code sent to ${_phone.text}',
      ),
      Stack(
        alignment: Alignment.center,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (var index = 0; index < _codeLength; index++) ...[
                  if (index == 3)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      child: Text(
                        '-',
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 24,
                        ),
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: _digit(index),
                  ),
                ],
              ],
            ),
          ),
          Positioned.fill(
            child: Opacity(
              opacity: 0,
              child: TextField(
                controller: _code,
                autofocus: true,
                enabled: !_busy,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                maxLength: _codeLength,
                showCursor: false,
                onChanged: _codeChanged,
                decoration: const InputDecoration(counterText: ''),
              ),
            ),
          ),
        ],
      ),
      ErrorLine(_error),
      const SizedBox(height: 22),
      if (_busy)
        const Center(child: CircularProgressIndicator())
      else
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              "Didn't get the SMS? ",
              style: TextStyle(color: context.lw.textMuted),
            ),
            GestureDetector(
              onTap: _wait > 0 ? null : _send,
              child: Text(
                _wait > 0
                    ? 'Resend (00:${_wait.toString().padLeft(2, '0')})'
                    : 'Resend',
                style: TextStyle(
                  color: context.lw.text,
                  decoration: TextDecoration.underline,
                ),
              ),
            ),
          ],
        ),
    ],
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      leading: IconButton(
        tooltip: 'Back',
        icon: Icon(Icons.arrow_back, color: context.lw.text),
        onPressed: _back,
      ),
    ),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 8, 22, 16),
        child: _codeSent ? _codeStep() : _numberStep(),
      ),
    ),
  );
}

class _DashedBorderPainter extends CustomPainter {
  final Color color;
  const _DashedBorderPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke;
    final outline = Path()
      ..addRRect(
        RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(12)),
      );
    for (final metric in outline.computeMetrics()) {
      for (double start = 0; start < metric.length; start += 11) {
        canvas.drawPath(metric.extractPath(start, start + 6), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorderPainter oldDelegate) =>
      oldDelegate.color != color;
}
