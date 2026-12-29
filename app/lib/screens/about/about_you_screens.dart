import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// One question on an "About you" page: chips or a dropdown.
class AboutQuestion {
  const AboutQuestion(
    this.key,
    this.label,
    this.options, {
    this.dropdown = false,
  });

  final String key;
  final String label;
  final List<String> options;
  final bool dropdown;
}

class AboutPage {
  const AboutPage(this.title, this.questions);

  final String title;
  final List<AboutQuestion> questions;
}

/// Q1–Q3, with the wording from the Figma file.
abstract final class AboutPages {
  static const homeAndFamily = AboutPage('Home and family', [
    AboutQuestion('relationship', 'What is your relationship status?', [
      'Single',
      'Married',
      'Divorced',
      'Widowed',
    ]),
    AboutQuestion('dependants', 'How many people do you support financially?', [
      '0',
      '1–2',
      '3–4',
      '5+',
    ]),
    AboutQuestion('home_owner', 'Who owns the house where you live?', [
      'Myself',
      'Family',
      'Landlord',
    ]),
    AboutQuestion('years_at_home', 'How long have you lived there?', [
      'Less than 2 years',
      '2 - 4 years',
      '4 - 6 years',
      '6 - 8 years',
      '8 - 10 years',
      'More than 10 years',
    ], dropdown: true),
  ]);

  static const workAndIncome = AboutPage('Work and income', [
    AboutQuestion('employment', 'What is your employment status?', [
      'Employed full-time',
      'Employed part-time',
      'Self-employed',
      'National Service',
      'Unemployed',
      'Civil Servant',
      'Student',
      'Retired',
    ], dropdown: true),
    AboutQuestion('industry', 'What industry do you work in?', [
      'Agriculture',
      'Banking and Finance',
      'Construction',
      'Education',
      'Energy',
      'Government',
      'Health',
      'Hospitality',
      'Information Technology',
      'Law Enforcement',
      'Legal',
      'Logistics',
      'Manufacturing',
      'Media and Communications',
      'Mining',
      'Oil & Gas',
      'Other Community Services',
      'Retail and Trade',
      'Transport',
      'Other',
    ], dropdown: true),
    AboutQuestion('income', 'How much do you earn every month?', [
      'Under 350,000 UGX',
      '350,001 - 700,000 UGX',
      '700,001 - 1,000,000 UGX',
      '1,000,001 - 2,000,000 UGX',
      'Above 2,000,000 UGX',
    ], dropdown: true),
    AboutQuestion('pay_frequency', 'How often do you get paid?', [
      'Daily',
      'Weekly',
      'Twice a month',
      'Monthly',
    ]),
  ]);

  static const borrowing = AboutPage('Borrowing and education', [
    AboutQuestion('borrowed', 'Did you borrow money in the last 12 months?', [
      'Yes, but I paid it off',
      'Yes, and I still owe money',
      'No, but I borrowed before',
    ]),
    AboutQuestion('education', 'What is your education level?', [
      'No formal education',
      'Primary',
      'Secondary',
      'Vocational',
      'University',
      'Postgraduate',
    ], dropdown: true),
    AboutQuestion('heard_from', 'How did you hear about us?', [
      'Facebook',
      'Instagram',
      'YouTube',
      'Family member',
      'Other',
    ]),
  ]);

  static const all = [homeAndFamily, workAndIncome, borrowing];
}

/// One "About you" page, step [step] of 4.
class AboutYouScreen extends StatefulWidget {
  const AboutYouScreen({
    super.key,
    required this.page,
    required this.step,
    required this.answers,
    required this.onBack,
    required this.onNext,
  });

  final AboutPage page;
  final int step;
  final Map<String, String> answers;
  final VoidCallback onBack;
  final VoidCallback onNext;

  @override
  State<AboutYouScreen> createState() => _AboutYouScreenState();
}

class _AboutYouScreenState extends State<AboutYouScreen> {
  bool get _complete =>
      widget.page.questions.every((q) => widget.answers[q.key] != null);

  Future<void> _choose(AboutQuestion q) async {
    final v = await showLwSheet<String>(context, (ctx) {
      final c = ctx.lw;
      return ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(ctx).height * 0.6,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 17, 22, 8),
              child: Text(
                q.label,
                style: lwText(
                  18,
                  weight: FontWeight.w700,
                  color: c.ink,
                  height: 1.3,
                ),
              ),
            ),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final o in q.options)
                    ListTile(
                      title: Text(
                        o,
                        style: lwText(
                          16,
                          weight: FontWeight.w500,
                          color: c.ink,
                        ),
                      ),
                      trailing: widget.answers[q.key] == o
                          ? const Icon(
                              Icons.check_rounded,
                              color: Color(0xFF7832A1),
                            )
                          : null,
                      onTap: () => Navigator.of(ctx).pop(o),
                    ),
                ],
              ),
            ),
          ],
        ),
      );
    });
    if (v != null) setState(() => widget.answers[q.key] = v);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final border = context.c(0xE4E9E6);
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    Widget chips(AboutQuestion q) => Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final o in q.options)
          LwPressable(
            onTap: () => setState(() => widget.answers[q.key] = o),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: widget.answers[q.key] == o
                    ? (context.isDark
                          ? const Color(0xFFF6F1F8)
                          : const Color(0xFF211825))
                    : c.surface,
                borderRadius: BorderRadius.circular(20),
                border: widget.answers[q.key] == o
                    ? null
                    : Border.all(color: border, width: 1.5),
              ),
              child: Text(
                o,
                style: lwText(
                  14,
                  weight: FontWeight.w600,
                  color: widget.answers[q.key] == o
                      ? (context.isDark
                            ? const Color(0xFF211825)
                            : Colors.white)
                      : c.ink,
                  height: 1.3,
                ),
              ),
            ),
          ),
      ],
    );
    Widget dropdown(AboutQuestion q) => GestureDetector(
      onTap: () => _choose(q),
      child: Container(
        constraints: const BoxConstraints(minHeight: 52),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: border, width: 1.5),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                widget.answers[q.key] ?? 'Choose one',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: lwText(
                  16,
                  weight: FontWeight.w500,
                  color: widget.answers[q.key] == null ? purple : c.ink,
                  height: 1.3,
                ),
              ),
            ),
            const SizedBox(width: 8),
            LwSvg('chev_down_purple', width: 20, height: 20, color: purple),
          ],
        ),
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _AboutHeader(step: widget.step, onBack: widget.onBack),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 2, 24, 16),
                children: [
                  _Progress(done: widget.step),
                  const SizedBox(height: 10),
                  Text(
                    widget.page.title,
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  for (final q in widget.page.questions) ...[
                    const SizedBox(height: 10),
                    Text(
                      q.label,
                      style: lwText(
                        15,
                        weight: FontWeight.w700,
                        color: c.ink,
                        height: 1.3,
                      ),
                    ),
                    const SizedBox(height: 10),
                    q.dropdown ? dropdown(q) : chips(q),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
              child: LwButton(
                label: 'Next',
                height: 56,
                fontSize: 17,
                onPressed: _complete ? widget.onNext : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AboutHeader extends StatelessWidget {
  const _AboutHeader({required this.step, required this.onBack});

  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) =>
      _StepTitle(title: 'About you', trailing: '$step of 4', onBack: onBack);
}

class _StepTitle extends StatelessWidget {
  const _StepTitle({
    required this.title,
    required this.trailing,
    required this.onBack,
  });

  final String title;
  final String trailing;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    // Same bar as StepHeader, with a different step count.
    final c = context.lw;
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
      child: Row(
        children: [
          LwPressable(
            onTap: onBack,
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: context.c(0xF5F7F5),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: LwSvg('chev_left_22', width: 22, height: 22, color: c.ink),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              title,
              style: lwText(
                16,
                weight: FontWeight.w600,
                color: c.ink,
                height: 1.3,
              ),
            ),
          ),
          Text(
            trailing,
            style: lwText(
              14,
              weight: FontWeight.w500,
              color: context.isDark
                  ? const Color(0xFFDCB0F4)
                  : const Color(0xFF7832A1),
              height: 1.3,
            ),
          ),
        ],
      ),
    );
  }
}

class _Progress extends StatelessWidget {
  const _Progress({required this.done});

  final int done;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      for (var i = 0; i < 4; i++) ...[
        if (i > 0) const SizedBox(width: 5),
        Expanded(
          child: Container(
            height: 5,
            decoration: BoxDecoration(
              color: i < done ? const Color(0xFF7832A1) : context.c(0xE4E9E6),
              borderRadius: BorderRadius.circular(3),
            ),
          ),
        ),
      ],
    ],
  );
}

/// Exposed for the family contact page, which is step 4 of 4.
class AboutStepBar extends StatelessWidget {
  const AboutStepBar({super.key, required this.step, required this.onBack});

  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _AboutHeader(step: step, onBack: onBack),
      Padding(
        padding: const EdgeInsets.fromLTRB(24, 2, 24, 0),
        child: _Progress(done: step),
      ),
    ],
  );
}
