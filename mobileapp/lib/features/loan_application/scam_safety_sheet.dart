import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// The four rules the scam-safety sheet teaches; the first one opens by default.
const scamRules = [
  (
    LucideIcons400.lockKeyhole,
    'Never share your PIN or SMS code',
    'No one from LendWise will ever ask for it. Not on a call, SMS or WhatsApp.',
  ),
  (
    LucideIcons400.coins,
    'Never pay to get a loan',
    'LendWise never asks for a fee before sending you a loan. Anyone who does is a scammer.',
  ),
  (
    LucideIcons400.smartphone,
    'Use only the LendWise app',
    'Apply, repay and talk to us only in this app. We do not lend through agents or social media.',
  ),
  (
    LucideIcons400.link2Off,
    "Don't tap unknown links",
    'We never send links that ask for your PIN, ID or money. Delete them.',
  ),
];

/// Shows the scam-safety sheet once per account, before the first loan request.
Future<void> showScamSafetyOnce(BuildContext context, AppState state) async {
  if (await state.scamTipsSeen) return;
  if (!context.mounted) return;
  await showScamSafetySheet(context);
  await state.markScamTipsSeen();
}

Future<void> showScamSafetySheet(BuildContext context) =>
    showBlurSheet<void>(context, builder: (sheet) => const ScamSafetySheet());

class ScamSafetySheet extends StatefulWidget {
  const ScamSafetySheet({super.key});

  @override
  State<ScamSafetySheet> createState() => _ScamSafetySheetState();
}

class _ScamSafetySheetState extends State<ScamSafetySheet> {
  int? _open = 0;

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(24, 0, 24, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Appear(
            child: SvgPicture.asset(
              'assets/illustrations/scam_safety.svg',
              height: 140,
              excludeFromSemantics: true,
            ),
          ),
          const SizedBox(height: 14),
          Text(
            'Stay safe from scams',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: lw.text,
              fontSize: 24,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Follow these rules to keep your money safe',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: lw.brandGreenText,
              fontSize: 15,
              fontWeight: FontWeight.w500,
            ),
          ),
          const SizedBox(height: 18),
          for (var i = 0; i < scamRules.length; i++) _rule(i),
          const SizedBox(height: 20),
          PrimaryButton(
            label: 'I understand',
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }

  Widget _rule(int i) {
    final (icon, title, body) = scamRules[i];
    final open = _open == i;
    final lw = context.lw;
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () => setState(() => _open = open ? null : i),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          crossAxisAlignment: open
              ? CrossAxisAlignment.start
              : CrossAxisAlignment.center,
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: lw.brandMint.withValues(alpha: 0.16),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, size: 22, color: lw.brandGreenText),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        color: lw.text,
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (open) ...[
                      const SizedBox(height: 4),
                      Text(
                        body,
                        style: TextStyle(
                          color: lw.textMuted,
                          fontSize: 14,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            AnimatedRotation(
              turns: open ? 0.5 : 0,
              duration: const Duration(milliseconds: 220),
              child: Icon(LucideIcons400.chevronDown, size: 20, color: lw.text),
            ),
          ],
        ),
      ),
    );
  }
}
