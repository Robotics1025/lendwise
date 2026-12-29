import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/auth_flow.dart';

/// OB2 "Sign up · phone number" and LI1 "Log in · phone number".
///
/// Purple header with the phone illustration, a white sheet with 31 px top
/// corners, the +256 pill and the number pill. Sign up adds the invite-code
/// card, the marketing consent and the terms line.
class PhoneScreen extends StatefulWidget {
  const PhoneScreen.signUp({
    super.key,
    required this.flow,
    required this.onContinue,
    required this.onReferral,
    required this.onTerms,
    required this.onPrivacy,
  }) : signUp = true,
       onBack = null;

  const PhoneScreen.logIn({
    super.key,
    required this.flow,
    required this.onContinue,
    required this.onBack,
  }) : signUp = false,
       onReferral = null,
       onTerms = null,
       onPrivacy = null;

  final AuthFlow flow;
  final bool signUp;
  /// May return a Future; the button shows progress until it completes.
  final FutureOr<void> Function() onContinue;
  final VoidCallback? onBack;
  final VoidCallback? onReferral;
  final VoidCallback? onTerms;
  final VoidCallback? onPrivacy;

  @override
  State<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends State<PhoneScreen> {
  late final _number = TextEditingController(text: widget.flow.spaced);
  final _focus = FocusNode();
  late final _terms = TapGestureRecognizer()..onTap = widget.onTerms;
  late final _privacy = TapGestureRecognizer()..onTap = widget.onPrivacy;

  @override
  void dispose() {
    _number.dispose();
    _focus.dispose();
    _terms.dispose();
    _privacy.dispose();
    super.dispose();
  }

  void _changed(String text) {
    widget.flow.setDigits(text);
    final spaced = widget.flow.spaced;
    if (spaced != text) {
      _number.value = TextEditingValue(
        text: spaced,
        selection: TextSelection.collapsed(offset: spaced.length),
      );
    }
  }

  Future<void> _continue() async {
    _focus.unfocus();
    await widget.onContinue();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final top = MediaQuery.paddingOf(context).top;
    final bottom = MediaQuery.paddingOf(context).bottom;
    // Small phones and an open keyboard: a shorter header and tighter sides.
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final narrow = MediaQuery.sizeOf(context).width < 380;
    final header = keyboard ? 96.0 : (narrow ? 196.0 : 228.0);
    final side = narrow ? 18.0 : 24.0;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: c.surface,
        body: ListenableBuilder(
          listenable: widget.flow,
          builder: (context, _) => LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight),
                child: IntrinsicHeight(
                  child: Stack(
                    children: [
                      // Purple header, 282 px in the frame including the status bar.
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        height: header + top,
                        color: LwColors.purple,
                      ),
                      if (!keyboard)
                        Positioned(
                          top: top + 8,
                          left: 0,
                          right: 0,
                          child: Center(child: _Illustration(scale: narrow ? 0.8 : 1)),
                        ),
                      if (widget.onBack != null)
                        Positioned(
                          top: top - 1,
                          left: 11,
                          child: LwBackArrow(onTap: widget.onBack!),
                        ),
                      Column(
                        children: [
                          SizedBox(height: header - 43 + top),
                          Expanded(
                            child: Container(
                              decoration: BoxDecoration(
                                color: c.surface,
                                borderRadius: const BorderRadius.vertical(
                                  top: Radius.circular(31),
                                ),
                              ),
                              padding: EdgeInsets.fromLTRB(
                                side,
                                keyboard ? 24 : 32,
                                side,
                                12 + bottom,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  _phoneRow(c, narrow),
                                  const SizedBox(height: 6),
                                  Text(
                                    widget.flow.digits.isNotEmpty &&
                                            !widget.flow.digits.startsWith('7')
                                        ? 'Uganda mobile numbers start with 7 (e.g. 701 648 706).'
                                        : 'Enter 9 digits starting with 7 (no leading 0).',
                                    textAlign: TextAlign.center,
                                    style: lwText(
                                      13,
                                      color: widget.flow.digits.isNotEmpty &&
                                              !widget.flow.digits.startsWith('7')
                                          ? LwColors.coral
                                          : c.inkSoft,
                                      height: 1.35,
                                    ),
                                  ),
                                  if (widget.signUp) ...[
                                    const SizedBox(height: 12),
                                    _ReferralCard(
                                      code: widget.flow.referralCode,
                                      onTap: widget.onReferral!,
                                    ),
                                  ],
                                  const Spacer(),
                                  const SizedBox(height: 20),
                                  if (widget.signUp) ...[
                                    _termsConsent(c),
                                    const SizedBox(height: 14),
                                    _consent(c),
                                    const SizedBox(height: 20),
                                  ],
                                  LwButton(
                                    label: 'Continue',
                                    height: 58,
                                    fontSize: 18,
                                    onPressed: widget.flow.phoneComplete &&
                                            (!widget.signUp ||
                                                widget.flow.termsAccepted)
                                        ? _continue
                                        : null,
                                  ),
                                  SizedBox(
                                    height: widget.signUp
                                        ? (keyboard ? 16 : 24)
                                        : 76,
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _phoneRow(LwColors c, bool narrow) {
    final pill = BoxDecoration(
      borderRadius: BorderRadius.circular(32),
      border: Border.all(color: c.fieldOutline, width: 1.2),
    );
    final size = narrow ? 16.0 : 18.0;
    final tall = narrow ? 56.0 : 64.0;
    final style = lwText(size, color: c.ink, height: 1.35);
    return Row(
      children: [
        Container(
          constraints: BoxConstraints(
            minWidth: narrow ? 92 : 108,
            minHeight: tall,
          ),
          padding: EdgeInsets.symmetric(horizontal: narrow ? 8 : 10),
          decoration: pill,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(2),
                child: const LwSvg('flag_uganda', width: 22, height: 14.667),
              ),
              SizedBox(width: narrow ? 6 : 10),
              Text('+256', style: style),
            ],
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: GestureDetector(
            onTap: _focus.requestFocus,
            child: Container(
              constraints: BoxConstraints(minHeight: tall),
              decoration: pill,
              padding: EdgeInsets.fromLTRB(narrow ? 16 : 20, 4, 12, 4),
              alignment: Alignment.centerLeft,
              child: TextField(
                controller: _number,
                focusNode: _focus,
                onChanged: _changed,
                keyboardType: TextInputType.phone,
                autofillHints: const [AutofillHints.telephoneNumberNational],
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[0-9 +]')),
                  LengthLimitingTextInputFormatter(16),
                ],
                style: style,
                cursorColor: c.ink,
                decoration: InputDecoration(
                  isCollapsed: true,
                  border: InputBorder.none,
                  hintText: '7XX XXX XXX',
                  hintStyle: lwText(size, color: c.inkHint, height: 1.35),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _termsConsent(LwColors c) {
    final base = lwText(14, color: c.ink, height: 1.35);
    final link = base.copyWith(
      decoration: TextDecoration.underline,
      fontWeight: FontWeight.w600,
    );
    return Semantics(
      checked: widget.flow.termsAccepted,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.flow.toggleTerms,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 160),
              width: 20,
              height: 20,
              margin: const EdgeInsets.only(top: 1),
              decoration: BoxDecoration(
                color: widget.flow.termsAccepted ? LwColors.purple : c.checkbox,
                borderRadius: BorderRadius.circular(5),
                border: Border.all(
                  color: widget.flow.termsAccepted
                      ? LwColors.purple
                      : c.checkboxBorder,
                  width: 1.5,
                ),
              ),
              child: widget.flow.termsAccepted
                  ? const Icon(Icons.check_rounded, size: 15, color: Colors.white)
                  : null,
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Text.rich(
                TextSpan(
                  style: base,
                  children: [
                    const TextSpan(text: 'I agree to LendWise’s '),
                    TextSpan(
                      text: 'Terms of Service',
                      style: link,
                      recognizer: _terms,
                    ),
                    const TextSpan(text: ' and '),
                    TextSpan(
                      text: 'Privacy Policy',
                      style: link,
                      recognizer: _privacy,
                    ),
                    const TextSpan(text: '.'),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _consent(LwColors c) => Semantics(
    checked: widget.flow.marketingConsent,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.flow.toggleConsent,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            width: 20,
            height: 20,
            margin: const EdgeInsets.only(top: 1),
            decoration: BoxDecoration(
              color: widget.flow.marketingConsent
                  ? LwColors.purple
                  : c.checkbox,
              borderRadius: BorderRadius.circular(5),
              border: Border.all(
                color: widget.flow.marketingConsent
                    ? LwColors.purple
                    : c.checkboxBorder,
                width: 1.5,
              ),
            ),
            child: widget.flow.marketingConsent
                ? const Icon(Icons.check_rounded, size: 15, color: Colors.white)
                : null,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Text(
              'I agree to receive personalised marketing and promotional messages from LendWise (optional).',
              style: lwText(14, color: c.ink, height: 1.35),
            ),
          ),
        ],
      ),
    ),
  );
}

/// The poster with the play-once GIF on top, 234 × 156.
class _Illustration extends StatelessWidget {
  const _Illustration({this.scale = 1});

  final double scale;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 234 * scale,
    height: 156 * scale,
    child: Stack(
      fit: StackFit.expand,
      children: [
        LwSvg('signup_poster', width: 234 * scale, height: 156 * scale),
        Image.asset(
          'assets/figma/signup_anim.gif',
          fit: BoxFit.contain,
          gaplessPlayback: true,
        ),
      ],
    ),
  );
}

class _ReferralCard extends StatelessWidget {
  const _ReferralCard({required this.code, required this.onTap});

  final String? code;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final iconColor = context.isDark ? c.ink : const Color(0xFF0B2440);
    return LwPressable(
      onTap: onTap,
      child: CustomPaint(
        foregroundPainter: _DashedBorder(color: c.referralBorder, radius: 20),
        child: Container(
          constraints: const BoxConstraints(minHeight: 68),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: c.referralCard,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: c.referralIconBg,
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: LwSvg(
                  'icon_gift',
                  width: 22,
                  height: 22,
                  color: iconColor,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      code == null
                          ? 'Have an invite code?'
                          : 'Referral code added',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: lwText(15, color: c.ink, height: 1.3, weight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      code ?? 'Add it (optional)',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: lwText(14, color: c.inkPurple, height: 1.3),
                    ),
                  ],
                ),
              ),
              LwSvg(
                'icon_chevron_right',
                width: 20,
                height: 20,
                color: iconColor,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DashedBorder extends CustomPainter {
  _DashedBorder({required this.color, required this.radius});

  final Color color;
  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(
          Offset.zero & size,
          Radius.circular(radius),
        ).deflate(0.5),
      );
    for (final metric in path.computeMetrics()) {
      var d = 0.0;
      while (d < metric.length) {
        canvas.drawPath(metric.extractPath(d, d + 4), paint);
        d += 7;
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorder old) => old.color != color;
}
