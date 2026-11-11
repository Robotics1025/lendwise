import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';

/// Common questions, shown on the Help tab and the Help page.
const helpFaq = [
  (
    'How long does a decision take?',
    'We aim to decide within one working day of starting the review. Your application\'s progress is always shown on your dashboard.',
  ),
  (
    'What will my loan cost?',
    'Before you apply you see an estimate of the total you would repay. If we approve you, your offer shows the exact total, every fee and every payment date. Nothing is final until you accept it.',
  ),
  (
    'Can I repay early?',
    'Yes. You can repay part or all of your loan early at any time. Early repayment is your legal right.',
  ),
  (
    'How do I repay?',
    'Open your loan and tap Repay. We send a Mobile Money request to your number; approve it with your PIN and you get a receipt in the app.',
  ),
  (
    'How do I get a higher limit?',
    'Repay on time. Each loan repaid on time can move you up a level. See Credit level in the Menu for your ladder.',
  ),
  (
    'My money has not arrived. What now?',
    'Payouts usually arrive within minutes. If yours could not be sent, the app tells you and our team contacts you. Nothing is owed until the money reaches you.',
  ),
  (
    'What happens if I pay late?',
    'Talk to us as early as you can. Late charges are simple interest only, never compounded, and capped. We never shame you or contact your family or friends.',
  ),
];

class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      actions: [
        IconButton(
          tooltip: 'Close',
          icon: Icon(LucideIcons400.x, color: context.lw.text),
          onPressed: () => context.pop(),
        ),
      ],
    ),
    body: ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      children: [
        Text(
          "We're here to help",
          textAlign: TextAlign.center,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 30,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 22),
        for (final (index, (question, answer)) in helpFaq.indexed) ...[
          Appear(
            delay: 60 * index,
            child: Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: context.isDark
                    ? context.lw.surfaceRaised
                    : context.lw.surface,
                borderRadius: BorderRadius.circular(20),
                boxShadow: softShadow(context),
              ),
              child: Theme(
                data: Theme.of(context)
                    .copyWith(dividerColor: Colors.transparent),
                child: Material(
                  type: MaterialType.transparency,
                  child: ExpansionTile(
                    iconColor: context.lw.text,
                    collapsedIconColor: context.lw.text,
                    title: Text(
                      question,
                      style: TextStyle(
                        color: context.lw.text,
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    expandedCrossAxisAlignment: CrossAxisAlignment.start,
                    childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
                    children: [
                      Text(
                        answer,
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 16,
                          height: 1.45,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 14),
        ],
        const SizedBox(height: 10),
        Text(
          'Contact us',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 20,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 12),
        const ContactActions(),
      ],
    ),
  );
}
