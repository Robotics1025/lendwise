import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// K0 "Verify ID · what you need".
class VerifyWhatYouNeedScreen extends StatelessWidget {
  const VerifyWhatYouNeedScreen({
    super.key,
    required this.onBack,
    required this.onHelp,
    required this.onStart,
  });

  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onStart;

  @override
  Widget build(BuildContext context) {
    final ink = context.c(0x101814);
    Widget need(String icon, String text) => Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: context.c(0xF0E6F5),
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: LwSvg(
              icon,
              width: 20,
              height: 20,
              color: context.isDark ? const Color(0xFFDCB0F4) : null,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Text(
              text,
              style: lwText(
                16,
                weight: FontWeight.w600,
                color: ink,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
    return LwFlowScaffold(
      onBack: onBack,
      onHelp: onHelp,
      helpColor: context.isDark ? const Color(0xFFDCB0F4) : null,
      bottom: LwButton(
        label: "Let's start",
        height: 58,
        fontSize: 17,
        onPressed: onStart,
      ),
      body: Column(
        children: [
          const SizedBox(height: 4),
          const _IdIllustration(),
          const SizedBox(height: 30),
          Text(
            'Verify your ID',
            textAlign: TextAlign.center,
            style: lwText(
              28,
              weight: FontWeight.w700,
              color: ink,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'It takes about 5 minutes. Have these ready:',
            textAlign: TextAlign.center,
            style: lwText(
              16,
              color: context.isDark
                  ? const Color(0xFFDCB0F4)
                  : const Color(0xFF7832A1),
              height: 1.35,
            ),
          ),
          const SizedBox(height: 26),
          Padding(
            padding: const EdgeInsets.only(left: 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                need('need_shield', 'Your Ugandan National ID card'),
                need('need_sun', 'A bright place, no glare'),
                need('need_clock', '5 minutes, in one go'),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Phone holding an ID card, with a second card tilted 10° in front.
class _IdIllustration extends StatelessWidget {
  const _IdIllustration();

  @override
  Widget build(BuildContext context) {
    Widget card(double w, double h, double scale) => Container(
      width: w,
      height: h,
      decoration: BoxDecoration(
        color: const Color(0xFFF0E6F5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Stack(
        children: [
          Positioned(
            left: 9.1 * scale,
            top: 20.5 * scale,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(5),
              child: Image.asset(
                'assets/figma/k0_face.jpg',
                width: 31.2 * scale,
                height: 41 * scale,
                fit: BoxFit.cover,
              ),
            ),
          ),
          for (final (i, w2) in [62.4, 53.3, 44.2, 35.1].indexed)
            Positioned(
              left: 48.1 * scale,
              top: (23.78 + 11.48 * i) * scale,
              child: Container(
                width: w2 * scale,
                height: 4.92 * scale,
                decoration: BoxDecoration(
                  color: const Color(0xFF7832A1),
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),
        ],
      ),
    );
    return FittedBox(
      fit: BoxFit.scaleDown,
      child: SizedBox(
        width: 300,
        height: 250,
        child: Stack(
          clipBehavior: Clip.hardEdge,
          children: [
            Positioned(
              left: 30,
              top: 5,
              child: LwSvg(
                'k0_circle',
                width: 240,
                height: 240,
                color: context.isDark ? const Color(0xFF2B2531) : null,
              ),
            ),
            Positioned(
              left: 90,
              top: 20,
              child: Container(
                width: 120,
                height: 210,
                decoration: BoxDecoration(
                  color: const Color(0xFF101814),
                  borderRadius: BorderRadius.circular(22),
                ),
                padding: const EdgeInsets.fromLTRB(6, 12, 6, 12),
                child: Container(
                  decoration: BoxDecoration(
                    color: const Color(0xFF211825),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  padding: const EdgeInsets.only(left: 8, top: 60),
                  alignment: Alignment.topLeft,
                  child: card(92, 58, 92 / 130),
                ),
              ),
            ),
            Positioned(
              left: 151.9,
              top: 160.7,
              child: Transform.rotate(
                angle: -10 * 3.1415926 / 180,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    boxShadow: const [
                      BoxShadow(
                        color: Color(0x2E000000),
                        blurRadius: 16,
                        offset: Offset(0, 8),
                      ),
                    ],
                  ),
                  child: card(130, 82, 1),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// K0b "Consent to check your ID".
class VerifyConsentScreen extends StatefulWidget {
  const VerifyConsentScreen({
    super.key,
    required this.onBack,
    required this.onHelp,
    required this.onPrivacy,
    required this.onAgree,
  });

  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onPrivacy;
  final VoidCallback onAgree;

  @override
  State<VerifyConsentScreen> createState() => _VerifyConsentScreenState();
}

class _VerifyConsentScreenState extends State<VerifyConsentScreen> {
  bool _validate = false;
  bool _readNotice = false;
  late final _link = TapGestureRecognizer()..onTap = widget.onPrivacy;

  @override
  void dispose() {
    _link.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    // Brand purple, matching the rest of onboarding (Figma K0b used green).
    final green = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1);
    final ink = context.c(0x101814);
    Widget item(String text, bool on, VoidCallback toggle) => Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Semantics(
        checked: on,
        child: LwPressable(
          onTap: toggle,
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: context.c(0xF6F7F6),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: on ? green : Colors.transparent,
                    borderRadius: BorderRadius.circular(7),
                    border: on
                        ? null
                        : Border.all(color: c.inkSoft, width: 2),
                  ),
                  alignment: Alignment.center,
                  child: on
                      ? const LwSvg('tick_white', width: 15, height: 15)
                      : null,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    text,
                    style: lwText(
                      15,
                      weight: FontWeight.w500,
                      color: ink,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    return LwFlowScaffold(
      onBack: widget.onBack,
      onHelp: widget.onHelp,
      helpColor: green,
      background: context.isDark ? c.page : Colors.white,
      bottom: LwButton(
        label: 'Agree and continue',
        kind: LwButtonKind.yellow,
        height: 58,
        radius: 29,
        fontSize: 17,
        onPressed: _validate && _readNotice ? widget.onAgree : null,
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Consent to check your ID',
            textAlign: TextAlign.center,
            style: lwText(
              26,
              weight: FontWeight.w700,
              color: ink,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            'We’ll ask gnuGrid to check your ID details.',
            textAlign: TextAlign.center,
            style: lwText(15, color: context.c(0x6B7570), height: 1.35),
          ),
          const SizedBox(height: 24),
          Center(
            child: Container(
              width: 84,
              height: 84,
              decoration: BoxDecoration(
                color: context.c(0xF2E7F7),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: LwSvg(
                'consent_shield',
                width: 40,
                height: 40,
                color: green,
              ),
            ),
          ),
          const SizedBox(height: 24),
          item(
            'I allow LendWise to validate my National ID details.',
            _validate,
            () => setState(() => _validate = !_validate),
          ),
          item(
            'I have read the privacy notice.',
            _readNotice,
            () => setState(() => _readNotice = !_readNotice),
          ),
          const SizedBox(height: 11),
          Align(
            alignment: Alignment.centerLeft,
            child: Text.rich(
              TextSpan(
                text: 'Read the privacy notice',
                recognizer: _link,
                style: lwText(
                  15,
                  weight: FontWeight.w700,
                  color: green,
                  height: 1.35,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
