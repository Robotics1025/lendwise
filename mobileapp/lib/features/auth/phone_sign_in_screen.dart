import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/validation/form_rules.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/mobile_money.dart';
import '../../data/phone_auth.dart';
import '../../providers/app_state.dart';
import 'sms_code.dart';

const _codeLength = 6;
const _resendSeconds = 60;
const _pinLength = 4;

enum _PinMode { enter, create, reset }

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
  final _pin = TextEditingController();
  final _nin = TextEditingController();
  late final SmsCode _sms = SmsCode(
    phone: widget.phoneAuthentication ?? defaultPhoneAuthentication(),
    onSent: _codeArrived,
    onProof: _finish,
    onError: _fail,
  );
  Timer? _timer;
  int _wait = 0;
  bool _codeSent = false;
  _PinMode? _pinMode;
  String? _idToken;
  bool _busy = false;

  /// For a PIN reset on an account that has no National ID on file yet.
  bool _noNin = false;
  int _shake = 0;
  String? _error;

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _code.dispose();
    _pin.dispose();
    _nin.dispose();
    super.dispose();
  }

  String? get _number => internationalPhone(_phone.text);

  int get _phoneDigits => _phone.text.replaceAll(RegExp(r'\D'), '').length;

  /// Shown once all 10 digits are typed but they are not a Uganda mobile number.
  String? get _phoneProblem =>
      _phoneDigits >= 10 && _number == null ? ugandaNumberHint : null;

  bool get _resetReady => _noNin || ninValid(_nin.text);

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
      _shake++;
      _code.clear();
      _pin.clear();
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
      final pinSet = await widget.appState.phonePinSet(idToken);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _idToken = idToken;
        _pinMode = pinSet ? _PinMode.enter : _PinMode.create;
        _pin.clear();
      });
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  void _pinChanged(String pin) {
    setState(() => _error = null);
    if (pin.length != _pinLength || _busy) return;
    final state = widget.appState;
    switch (_pinMode!) {
      case _PinMode.enter:
        _signIn(() => state.signInWithPhone(_idToken!, pin));
      case _PinMode.create:
        // One entry is enough: the PIN can be reset later with the phone and NIN.
        final problem = pinProblem(pin);
        if (problem != null) return _fail(problem);
        _signIn(() => state.signInWithPhone(_idToken!, pin));
      case _PinMode.reset:
        if (!_resetReady) return;
        final problem = pinProblem(pin);
        if (problem != null) return _fail(problem);
        _signIn(() => state.resetPin(_idToken!, pin, _noNin ? '' : _nin.text));
    }
  }

  Future<void> _signIn(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
      final seen = await widget.appState.welcomeSeen;
      if (mounted) context.go(seen ? '/dashboard/home' : '/auth/welcome');
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  void _back() {
    if (_pinMode == _PinMode.reset) {
      setState(() {
        _pinMode = _PinMode.enter;
        _noNin = false;
        _nin.clear();
        _error = null;
        _pin.clear();
      });
    } else if (_pinMode != null) {
      setState(() {
        _pinMode = null;
        _idToken = null;
        _codeSent = false;
        _error = null;
        _code.clear();
        _pin.clear();
      });
    } else if (_codeSent) {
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

  /// The invite code is the inviting friend's phone number (what Invite friends shares), so
  /// the sheet asks for a Uganda mobile number and keeps it as 07XXXXXXXX.
  Future<void> _askReferral() async {
    final field = TextEditingController(text: widget.appState.referralCode);
    String? problem;
    final code = await showBlurSheet<String>(
      context,
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Who invited you?',
                style: TextStyle(
                  color: sheet.lw.text,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Enter the phone number of the friend who invited you.',
                style: TextStyle(color: sheet.lw.textMuted, fontSize: 15),
              ),
              const SizedBox(height: 18),
              PillField(
                key: const ValueKey('referral-number'),
                controller: field,
                hint: '0772 123 456',
                keyboardType: TextInputType.phone,
                maxLength: 16,
                errorText: problem,
                onChanged: (_) {
                  if (problem != null) setSheet(() => problem = null);
                },
              ),
              const SizedBox(height: 18),
              PrimaryButton(
                label: 'Save',
                onPressed: () {
                  final typed = field.text.trim();
                  if (typed.isEmpty) return Navigator.of(sheet).pop('');
                  final msisdn = normaliseMsisdn(typed);
                  if (msisdn == null) {
                    return setSheet(
                      () => problem =
                          'Enter the phone number of the friend who invited you, like 0772 123 456.',
                    );
                  }
                  Navigator.of(sheet).pop('0${msisdn.substring(4)}');
                },
              ),
            ],
          ),
        ),
      ),
    );
    if (code == null || !mounted) return;
    setState(() {
      _error = null;
      widget.appState.referralCode = code;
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
                child: Icon(LucideIcons400.gift, color: context.lw.text),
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
                      code.isEmpty
                          ? 'Add it here'
                          : 'Invited by ${displayMsisdn(code)}',
                      style: TextStyle(
                        color: context.lw.textMuted,
                        fontSize: 16,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(LucideIcons400.chevronRight, color: context.lw.text),
            ],
          ),
        ),
      ),
    );
  }

  Widget _marketingConsent() {
    void toggle() => setState(widget.appState.toggleMarketingOptIn);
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
                      errorText: _phoneProblem,
                      errorMaxLines: 2,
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
        disabledReason: _phoneProblem == null
            ? 'Enter your 10-digit phone number.'
            : null,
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

  Widget _digit(int index, String entered, bool hidden) => Container(
    width: 46,
    height: 62,
    alignment: Alignment.center,
    decoration: _box(active: index == entered.length),
    child: Text(
      index >= entered.length
          ? ''
          : hidden
          ? '•'
          : entered[index],
      style: TextStyle(
        color: context.lw.text,
        fontSize: 24,
        fontWeight: FontWeight.w600,
      ),
    ),
  );

  /// Visible boxes over an invisible field, which keeps the keyboard and SMS autofill.
  Widget _boxes({
    required TextEditingController controller,
    required int length,
    required ValueChanged<String> onChanged,
    required Key key,
    bool hidden = false,
    bool autofocus = true,
    bool enabled = true,
  }) => Shake(
    trigger: _shake,
    child: Stack(
      alignment: Alignment.center,
      children: [
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var index = 0; index < length; index++) ...[
                if (index == 3 && length == _codeLength)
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
                  child: _digit(index, controller.text, hidden),
                ),
              ],
            ],
          ),
        ),
        Positioned.fill(
          child: Opacity(
            opacity: 0,
            child: TextField(
              key: key,
              controller: controller,
              autofocus: autofocus,
              enabled: enabled && !_busy,
              keyboardType: TextInputType.number,
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                LengthLimitingTextInputFormatter(length),
              ],
              autofillHints: hidden ? null : const [AutofillHints.oneTimeCode],
              obscureText: hidden,
              maxLength: length,
              showCursor: false,
              onChanged: onChanged,
              decoration: const InputDecoration(counterText: ''),
            ),
          ),
        ),
      ],
    ),
  );

  Widget _pinStep() {
    final mode = _pinMode!;
    final (title, body) = switch (mode) {
      _PinMode.enter => ('Enter your PIN', 'Your 4-digit LendWise PIN.'),
      _PinMode.create => (
        'Create your PIN',
        "You'll use this 4-digit PIN to log in.",
      ),
      _PinMode.reset => (
        'Reset your PIN',
        'If you have added your National ID, enter its number first.',
      ),
    };
    return ListView(
      children: [
        _heading(title, body),
        if (mode == _PinMode.reset) ...[
          if (!_noNin) ...[
            PillField(
              key: const ValueKey('reset-nin'),
              controller: _nin,
              hint: 'National ID number',
              maxLength: 14,
              inputFormatters: ninFormatters,
              errorText: ninProblem(_nin.text),
              onChanged: (_) => setState(() => _error = null),
            ),
            Center(
              child: TextButton(
                onPressed: () => setState(() {
                  _noNin = true;
                  _nin.clear();
                }),
                child: Text(
                  "I haven't added my National ID yet",
                  style: TextStyle(color: context.lw.textMuted),
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Center(
            child: Text(
              'New 4-digit PIN',
              style: TextStyle(color: context.lw.text, fontSize: 16),
            ),
          ),
          const SizedBox(height: 12),
        ],
        _boxes(
          key: ValueKey(mode),
          controller: _pin,
          length: _pinLength,
          hidden: true,
          autofocus: mode != _PinMode.reset,
          enabled: mode != _PinMode.reset || _resetReady,
          onChanged: _pinChanged,
        ),
        if (mode == _PinMode.reset && !_resetReady)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(
              'Enter your National ID number first.',
              textAlign: TextAlign.center,
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
          ),
        ErrorLine(_error),
        const SizedBox(height: 22),
        if (_busy)
          const Center(child: CircularProgressIndicator())
        else if (mode == _PinMode.enter)
          Center(
            child: GestureDetector(
              onTap: () => setState(() {
                _pinMode = _PinMode.reset;
                _error = null;
                _pin.clear();
              }),
              child: Text(
                'Forgot PIN?',
                style: TextStyle(
                  color: context.lw.text,
                  decoration: TextDecoration.underline,
                ),
              ),
            ),
          ),
      ],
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
      _boxes(
        key: const ValueKey('code'),
        controller: _code,
        length: _codeLength,
        onChanged: _codeChanged,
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
        icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
        onPressed: _back,
      ),
    ),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 8, 22, 16),
        child: Appear(
          key: ValueKey('$_codeSent$_pinMode'),
          child: _pinMode != null
              ? _pinStep()
              : _codeSent
              ? _codeStep()
              : _numberStep(),
        ),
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
