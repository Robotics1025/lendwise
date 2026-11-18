import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/validation/form_rules.dart';
import '../../data/mobile_money.dart';
import '../../logic/sign_in_flow.dart';
import '../../logic/sms_code.dart';
import '../../providers/app_state.dart';
import '../design/components.dart';
import '../design/tokens.dart';
import 'auth_scaffold.dart';

/// Figma OB2 (and LG1): the phone number, an optional invite from a friend, the marketing
/// choice, then Continue sends the SMS code.
class PhonePage extends StatefulWidget {
  final AppState appState;
  final SignInFlow flow;
  const PhonePage({super.key, required this.appState, required this.flow});

  @override
  State<PhonePage> createState() => _PhonePageState();
}

class _PhonePageState extends State<PhonePage> {
  final _phone = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _phone.text = widget.flow.typed;
  }

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  String? get _number => internationalPhone(_phone.text);
  int get _digits => _phone.text.replaceAll(RegExp(r'\D'), '').length;

  void _send() {
    final number = _number;
    if (number == null || _busy) return;
    final flow = widget.flow;
    flow
      ..number = number
      ..typed = _phone.text;
    setState(() {
      _busy = true;
      _error = null;
    });
    flow.listen(
      sent: () {
        if (!mounted) return;
        setState(() => _busy = false);
        context.push('/auth/code');
      },
      proof: (token) {
        if (!mounted) return;
        setState(() => _busy = false);
        flow.idToken = token;
        context.push('/auth/code?verified=1');
      },
      error: (message) {
        if (mounted) {
          setState(() {
            _busy = false;
            _error = message;
          });
        }
      },
    );
    flow.sms.send(number);
  }

  Future<void> _askReferral() async {
    final code = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (_) => _ReferralSheet(initial: widget.appState.referralCode),
    );
    if (code != null) setState(() => widget.appState.referralCode = code);
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.appState;
    final referral = state.referralCode;
    final valid = _number != null;
    final problem = _digits >= 10 && !valid ? ugandaNumberHint : null;
    return AuthScaffold(
      title: 'Enter your phone number',
      subtitle: "You'll receive a one-time code via SMS.",
      onBack: () => context.canPop() ? context.pop() : null,
      children: [
        Row(
          children: [
            Container(
              height: 64,
              width: 108,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(32),
                border: Border.all(color: const Color(0xFF3E4C59), width: 1.2),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  SvgPicture.asset(
                    'assets/brand/flag_ug.svg',
                    width: 22,
                    height: 15,
                  ),
                  const SizedBox(width: 10),
                  Text('+256', style: lwText(18, color: Lw.text, height: 1.35)),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: TextField(
                key: const ValueKey('phone-number'),
                controller: _phone,
                autofocus: true,
                keyboardType: TextInputType.phone,
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[0-9 -]')),
                  LengthLimitingTextInputFormatter(13),
                ],
                onChanged: (_) => setState(() => _error = null),
                onSubmitted: (_) => _send(),
                style: lwText(18, color: Lw.text, height: 1.35),
                decoration: InputDecoration(
                  hintText: '0XX-XXX-XXXX',
                  hintStyle: lwText(18, color: const Color(0xFF8A949C)),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 20,
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(32),
                    borderSide: const BorderSide(
                      color: Color(0xFF3E4C59),
                      width: 1.2,
                    ),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(32),
                    borderSide: const BorderSide(
                      color: AuthScaffold.titleColor,
                      width: 2,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        if (problem != null) ...[
          const SizedBox(height: 8),
          Text(problem, style: lwText(14, color: Lw.danger)),
        ],
        const SizedBox(height: 16),
        _DashedCard(
          onTap: _askReferral,
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(
                  color: Color(0xFFF1F4F7),
                  shape: BoxShape.circle,
                ),
                child: const Icon(LucideIcons400.gift, size: 22, color: Lw.ink),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      referral.isEmpty
                          ? 'Have a referral code?'
                          : 'Invited by a friend',
                      style: lwText(16, color: Lw.text, height: 1.35),
                    ),
                    Text(
                      referral.isEmpty
                          ? 'Add it here'
                          : displayMsisdn(
                              normaliseMsisdn(referral) ?? referral,
                            ),
                      style: lwText(
                        15,
                        color: const Color(0xFF6B7780),
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                referral.isEmpty
                    ? LucideIcons400.chevronRight
                    : LucideIcons400.circleCheck,
                size: 20,
                color: referral.isEmpty ? Lw.ink : Lw.green,
              ),
            ],
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 16),
          Text(_error!, style: lwText(15, color: Lw.danger)),
        ],
      ],
      bottom: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              InkWell(
                onTap: () => setState(state.toggleMarketingOptIn),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      width: 22,
                      height: 22,
                      margin: const EdgeInsets.only(top: 1),
                      decoration: BoxDecoration(
                        color: state.marketingOptIn
                            ? Lw.green
                            : const Color(0xFFE8F8EE),
                        borderRadius: BorderRadius.circular(5),
                        border: Border.all(
                          color: const Color(0xFF3DDC84),
                          width: 1.5,
                        ),
                      ),
                      child: state.marketingOptIn
                          ? const Icon(
                              LucideIcons400.check,
                              size: 16,
                              color: Colors.white,
                            )
                          : null,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Text(
                        'I agree to receive personalised marketing and promotional '
                        'messages from LendWise.',
                        style: lwText(14, color: Lw.text, height: 1.35),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),
              _PillButton(
                label: 'Continue',
                busy: _busy,
                onPressed: valid ? _send : null,
              ),
              const SizedBox(height: 10),
              Text(
                valid ? '' : 'Enter your 10-digit phone number.',
                style: lwText(13, color: const Color(0xFF6B7780)),
              ),
              const SizedBox(height: 6),
              Text.rich(
                TextSpan(
                  style: lwText(13, color: Lw.text, height: 1.35),
                  children: [
                    const TextSpan(
                      text: 'By registering you agree to LendWise’s ',
                    ),
                    _link('Terms of Service', '/legal/terms'),
                    const TextSpan(text: ' and '),
                    _link('Privacy Policy', '/legal/privacy'),
                    const TextSpan(text: '.'),
                  ],
                ),
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }

  TextSpan _link(String text, String route) => TextSpan(
    text: text,
    style: const TextStyle(decoration: TextDecoration.underline),
    recognizer: TapGestureRecognizer()..onTap = () => context.push(route),
  );
}

/// Figma "Continue": a grey pill until the number is complete, then LendWise green.
class _PillButton extends StatelessWidget {
  final String label;
  final bool busy;
  final VoidCallback? onPressed;
  const _PillButton({required this.label, this.busy = false, this.onPressed});

  @override
  Widget build(BuildContext context) {
    final on = onPressed != null;
    return Semantics(
      button: true,
      enabled: on,
      label: label,
      excludeSemantics: true,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        height: 58,
        decoration: BoxDecoration(
          color: on ? Lw.green : const Color(0xFFF2F4F7),
          borderRadius: BorderRadius.circular(29),
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            borderRadius: BorderRadius.circular(29),
            onTap: on && !busy ? onPressed : null,
            child: Center(
              child: busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.4,
                        color: Colors.white,
                      ),
                    )
                  : Text(
                      label,
                      style: lwText(
                        18,
                        weight: FontWeight.w700,
                        color: on ? Colors.white : const Color(0xFF4A5560),
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DashedCard extends StatelessWidget {
  final Widget child;
  final VoidCallback onTap;
  const _DashedCard({required this.child, required this.onTap});

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _DashPainter(),
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        child: child,
      ),
    ),
  );
}

class _DashPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rrect = RRect.fromRectAndRadius(
      Offset.zero & size,
      const Radius.circular(14),
    );
    final path = Path()..addRRect(rrect);
    final paint = Paint()
      ..color = const Color(0xFF8A949C)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (final metric in path.computeMetrics()) {
      for (double d = 0; d < metric.length; d += 9) {
        canvas.drawPath(metric.extractPath(d, d + 5), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Figma OB2b: the friend who invited you enters as their phone number.
class _ReferralSheet extends StatefulWidget {
  final String initial;
  const _ReferralSheet({required this.initial});

  @override
  State<_ReferralSheet> createState() => _ReferralSheetState();
}

class _ReferralSheetState extends State<_ReferralSheet> {
  late final _field = TextEditingController(text: widget.initial);
  String? _problem;

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  void _save() {
    final text = _field.text.trim();
    if (text.isEmpty) return Navigator.of(context).pop('');
    final msisdn = normaliseMsisdn(text);
    if (msisdn == null) {
      setState(
        () => _problem = 'Enter the phone number of the friend who invited you, like 0772 123 456.',
      );
      return;
    }
    Navigator.of(context).pop('0${msisdn.substring(4)}');
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(
      24,
      12,
      24,
      20 + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            width: 40,
            height: 5,
            decoration: BoxDecoration(
              color: Lw.line,
              borderRadius: BorderRadius.circular(3),
            ),
          ),
        ),
        const SizedBox(height: 18),
        Text('Who invited you?', style: lwText(22, weight: FontWeight.w700)),
        const SizedBox(height: 6),
        Text(
          'Enter your friend’s LendWise phone number. They get a thank-you when you borrow.',
          style: lwText(15, color: Lw.muted),
        ),
        const SizedBox(height: 18),
        TextField(
          key: const ValueKey('referral-number'),
          controller: _field,
          autofocus: true,
          keyboardType: TextInputType.phone,
          onChanged: (_) => setState(() => _problem = null),
          onSubmitted: (_) => _save(),
          style: lwText(18, color: Lw.text),
          decoration: InputDecoration(
            hintText: '07XX XXX XXX',
            errorText: _problem,
            errorMaxLines: 3,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 20,
              vertical: 18,
            ),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
          ),
        ),
        const SizedBox(height: 18),
        LwButton('Save', onPressed: _save),
      ],
    ),
  );
}
