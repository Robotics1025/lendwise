import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

const _purpleBar = Color(0xFF8839B7);

Color _inkPurple(BuildContext context) =>
    context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF612785);

/// "Get money" top bar with the round close/back button and "1 of 4".
class _BorrowTopBar extends StatelessWidget {
  const _BorrowTopBar({
    required this.step,
    required this.onTap,
    this.close = false,
  });

  final int step;
  final VoidCallback onTap;
  final bool close;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
      child: Column(
        children: [
          Row(
            children: [
              Semantics(
                button: true,
                label: close ? 'Close' : 'Back',
                child: LwPressable(
                  onTap: onTap,
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: c.surface,
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: LwSvg(
                      close ? 'icon_close_22' : 'chev_left_22',
                      width: 22,
                      height: 22,
                      color: c.ink,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Get money',
                  style: lwText(
                    18,
                    weight: FontWeight.w700,
                    color: c.ink,
                    height: 1.3,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '$step of 4',
                style: lwText(
                  14,
                  weight: FontWeight.w500,
                  color: _inkPurple(context),
                  height: 1.3,
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          Row(
            children: [
              for (var i = 0; i < 4; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                Expanded(
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 300),
                    height: 5,
                    decoration: BoxDecoration(
                      color: i < step ? _purpleBar : context.c(0xE4E9E6),
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// The black "Next" button used on B1 and B2.
class _DarkButton extends StatelessWidget {
  const _DarkButton({
    required this.label,
    required this.onTap,
    this.radius = 16,
    this.height = 56,
  });

  final String label;
  final VoidCallback? onTap;
  final double radius;
  final double height;

  @override
  Widget build(BuildContext context) => LwPressable(
    onTap: onTap,
    child: AnimatedOpacity(
      duration: const Duration(milliseconds: 180),
      opacity: onTap == null ? 0.4 : 1,
      child: Container(
        constraints: BoxConstraints(minHeight: height),
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: context.isDark
              ? const Color(0xFF9B50C9)
              : const Color(0xFF18151C),
          borderRadius: BorderRadius.circular(radius),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          textAlign: TextAlign.center,
          style: lwText(
            17,
            weight: radius > 20 ? FontWeight.w700 : FontWeight.w600,
            color: Colors.white,
            height: 1.3,
          ),
        ),
      ),
    ),
  );
}

/// B1 "How much do you need?"
class BorrowAmountScreen extends StatefulWidget {
  const BorrowAmountScreen({
    super.key,
    required this.flow,
    required this.onClose,
    required this.onNext,
    required this.onAboveLimit,
  });

  final BorrowFlow flow;
  final VoidCallback onClose;
  final VoidCallback onNext;
  final VoidCallback onAboveLimit;

  @override
  State<BorrowAmountScreen> createState() => _BorrowAmountScreenState();
}

class _BorrowAmountScreenState extends State<BorrowAmountScreen>
    with SingleTickerProviderStateMixin {
  late final _caret = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1000),
  )..repeat(reverse: true);

  BorrowFlow get f => widget.flow;

  @override
  void dispose() {
    _caret.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final amount = f.amount;
    final valid = amount >= f.min && amount <= f.max;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _BorrowTopBar(step: 1, onTap: widget.onClose, close: true),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 18,
                      ),
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(22),
                      ),
                      child: Column(
                        children: [
                          Text(
                            'How much do you need?',
                            textAlign: TextAlign.center,
                            style: lwText(
                              17,
                              weight: FontWeight.w500,
                              color: c.ink,
                              height: 1.3,
                            ),
                          ),
                          const SizedBox(height: 10),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.baseline,
                              textBaseline: TextBaseline.alphabetic,
                              children: [
                                Text(
                                  'UGX',
                                  style: lwText(
                                    22,
                                    weight: FontWeight.w600,
                                    color: _inkPurple(context),
                                    height: 1.3,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  amount == 0 ? '0' : ugx(amount),
                                  style: lwText(
                                    48,
                                    weight: FontWeight.w700,
                                    color: amount == 0 ? c.inkHint : c.ink,
                                    height: 1.3,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                FadeTransition(
                                  opacity: _caret,
                                  child: Container(
                                    width: 3,
                                    height: 46,
                                    color: _purpleBar,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          GestureDetector(
                            onTap: widget.onAboveLimit,
                            child: Text(
                              'UGX ${ugx(f.min)} to UGX ${ugx(f.max)}',
                              textAlign: TextAlign.center,
                              style: lwText(
                                14,
                                weight: FontWeight.w500,
                                color: amount > f.max
                                    ? LwColors.coral
                                    : context.c(0x554B5E),
                                height: 1.3,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(top: 14),
                      child: Text(
                        'Review the total cost before you send your request.',
                        style: lwText(13, color: context.c(0x554B5E)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
              child: _DarkButton(
                label: 'Next',
                onTap: amount == 0
                    ? null
                    : () {
                        if (amount > f.max) {
                          widget.onAboveLimit();
                        } else if (valid) {
                          widget.onNext();
                        } else {
                          HapticFeedback.heavyImpact();
                        }
                      },
              ),
            ),
            LwNumberPad(
              onDigit: (d) {
                if (f.digits.isEmpty && d == '0') return;
                if (f.digits.length >= 9) return;
                setState(() => f.digits += d);
              },
              onDelete: () {
                if (f.digits.isEmpty) return;
                setState(
                  () => f.digits = f.digits.substring(0, f.digits.length - 1),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

/// B2 "What is the loan for?"
class BorrowPurposeScreen extends StatefulWidget {
  const BorrowPurposeScreen({
    super.key,
    required this.flow,
    required this.onBack,
    required this.onNext,
  });

  final BorrowFlow flow;
  final VoidCallback onBack;
  final VoidCallback onNext;

  static const purposes = [
    ('Personal', 'purpose_personal'),
    ('Business', 'purpose_business'),
    ('School fees', 'purpose_school'),
    ('Medical', 'purpose_medical'),
    ('Buy goods', 'purpose_goods'),
    ('Emergency', 'purpose_emergency'),
  ];

  @override
  State<BorrowPurposeScreen> createState() => _BorrowPurposeScreenState();
}

class _BorrowPurposeScreenState extends State<BorrowPurposeScreen>
    with SingleTickerProviderStateMixin {
  late final _t = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..forward();

  @override
  void dispose() {
    _t.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final f = widget.flow;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _BorrowTopBar(step: 2, onTap: widget.onBack),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
                children: [
                  Text(
                    'What is the loan for?',
                    style: lwText(
                      25,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Choose the main reason. It won’t change your offer.',
                    style: lwText(15, color: context.c(0x554B5E), height: 1.3),
                  ),
                  const SizedBox(height: 20),
                  for (final (i, (label, art))
                      in BorrowPurposeScreen.purposes.indexed)
                    AnimatedBuilder(
                      animation: _t,
                      builder: (context, child) {
                        final start = 0.05 + i * 0.06;
                        final p = Curves.easeOut.transform(
                          ((_t.value - start) / 0.2).clamp(0.0, 1.0),
                        );
                        final s = Curves.easeOutBack.transform(
                          ((_t.value - start - 0.07) / 0.3).clamp(0.0, 1.0),
                        );
                        return Opacity(
                          opacity: p,
                          child: Transform.translate(
                            offset: Offset(0, 14 * (1 - p)),
                            child: _PurposeRow(
                              label: label,
                              art: art,
                              artScale: 0.6 + 0.4 * s,
                              selected: f.purpose == label,
                              onTap: () => setState(() => f.purpose = label),
                            ),
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
              child: _DarkButton(
                label: 'Next',
                onTap: f.purpose == null ? null : widget.onNext,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PurposeRow extends StatelessWidget {
  const _PurposeRow({
    required this.label,
    required this.art,
    required this.artScale,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final String art;
  final double artScale;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: LwPressable(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          constraints: const BoxConstraints(minHeight: 64),
          padding: const EdgeInsets.fromLTRB(20, 7, 14, 7),
          decoration: BoxDecoration(
            color: selected ? context.c(0xF1E5F6) : c.surface,
            borderRadius: BorderRadius.circular(15),
            border: Border.all(
              color: selected ? _purpleBar : context.c(0xE4E9E6),
              width: selected ? 2 : 1,
            ),
          ),
          child: Row(
            children: [
              if (selected) ...[
                const LwSvg('purpose_selected', width: 22, height: 22),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Text(
                  label,
                  style: lwText(
                    17,
                    weight: FontWeight.w600,
                    color: selected ? _inkPurple(context) : c.ink,
                  ),
                ),
              ),
              Transform.scale(
                scale: artScale,
                child: LwSvg(art, width: 50, height: 50),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// B3 "Choose a repayment period".
class BorrowPeriodScreen extends StatefulWidget {
  const BorrowPeriodScreen({
    super.key,
    required this.flow,
    required this.onBack,
    required this.onNext,
  });

  final BorrowFlow flow;
  final VoidCallback onBack;
  final VoidCallback onNext;

  @override
  State<BorrowPeriodScreen> createState() => _BorrowPeriodScreenState();
}

class _BorrowPeriodScreenState extends State<BorrowPeriodScreen> {
  BorrowFlow get f => widget.flow;

  void _set(int days) {
    final (lo, hi) = f.gateway.dayRange;
    final v = days.clamp(lo, hi);
    if (v == f.days) return;
    HapticFeedback.selectionClick();
    setState(() => f.days = v);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final (lo, hi) = f.gateway.dayRange;
    final q = f.quote;
    final ink2 = context.c(0x554B5E);
    final purple = _inkPurple(context);
    Widget row(String k, String v) => LayoutBuilder(
      builder: (context, box) => Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(child: Text(k, style: lwText(14, color: purple))),
          const SizedBox(width: 12),
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
            child: Text(
              v,
              textAlign: TextAlign.end,
              style: lwText(14, weight: FontWeight.w600, color: c.ink),
            ),
          ),
        ],
      ),
    );
    Widget chip(int d) {
      final on = f.days == d;
      return LwPressable(
        onTap: () => _set(d),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 11),
          decoration: BoxDecoration(
            color: on ? context.c(0xECE5EF) : context.c(0xF1F3F2),
            borderRadius: BorderRadius.circular(22),
            border: Border.all(
              color: on ? _purpleBar : Colors.transparent,
              width: 1.5,
            ),
          ),
          child: Text(
            _period(d),
            style: lwText(
              14,
              weight: FontWeight.w600,
              color: on ? purple : c.ink,
            ),
          ),
        ),
      );
    }

    Widget stepper({required bool plus}) => LwPressable(
      onTap: () {
        // Step to the next allowed period (7, 14, 21, 30 days).
        final days = f.gateway.allowedDays;
        final i = days.indexOf(f.days);
        final next = i < 0 ? f.days : days[(i + (plus ? 1 : -1)).clamp(0, days.length - 1)];
        _set(next);
      },
      child: Container(
        width: 56,
        height: 56,
        decoration: BoxDecoration(
          color: plus ? _purpleBar : context.c(0xF1F3F2),
          shape: BoxShape.circle,
        ),
        alignment: Alignment.center,
        child: Icon(
          plus ? Icons.add_rounded : Icons.remove_rounded,
          size: 26,
          color: plus ? Colors.white : _purpleBar,
        ),
      ),
    );

    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _LegacyHeader(step: 3, onBack: widget.onBack),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(22, 18, 22, 12),
                children: [
                  Text(
                    'Choose a repayment period',
                    style: lwText(
                      25,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'UGX ${ugx(f.amount)} loan · ${_rangeLabel(lo, hi)}',
                    style: lwText(15, color: ink2, height: 1.35),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      stepper(plus: false),
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          child: Column(
                            children: [
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                child: AnimatedSwitcher(
                                  duration: const Duration(milliseconds: 180),
                                  transitionBuilder: (child, a) => FadeTransition(
                                    opacity: a,
                                    child: SlideTransition(
                                      position: Tween(
                                        begin: const Offset(0, 0.15),
                                        end: Offset.zero,
                                      ).animate(a),
                                      child: child,
                                    ),
                                  ),
                                  child: Text(
                                    '${f.days % 7 == 0 ? f.days ~/ 7 : f.days}',
                                    key: ValueKey(f.days),
                                    style: lwText(
                                      72,
                                      weight: FontWeight.w700,
                                      color: c.ink,
                                    ).copyWith(letterSpacing: -2.16, height: 1.05),
                                  ),
                                ),
                              ),
                              Text(
                                f.days % 7 == 0 ? (f.days == 7 ? 'week' : 'weeks') : 'days',
                                textAlign: TextAlign.center,
                                style: lwText(
                                  17,
                                  weight: FontWeight.w500,
                                  color: purple,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      stepper(plus: true),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Wrap(
                    alignment: WrapAlignment.center,
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      for (final d in f.gateway.allowedDays.length <= 4
                          ? f.gateway.allowedDays
                          : [lo, ((lo + hi) / 2).round(), hi])
                        chip(d),
                    ],
                  ),
                  const SizedBox(height: 23),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(23),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Total to repay',
                          style: lwText(
                            14,
                            weight: FontWeight.w500,
                            color: ink2,
                          ),
                        ),
                        const SizedBox(height: 2),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerLeft,
                          child: Text(
                            'UGX ${ugx(q.total)}',
                            style: lwText(
                              30,
                              weight: FontWeight.w700,
                              color: c.ink,
                            ),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Due ${shortDate(q.dueDate)}',
                          style: lwText(
                            15,
                            weight: FontWeight.w600,
                            color: purple,
                          ),
                        ),
                        const SizedBox(height: 14),
                        Container(height: 1, color: context.c(0xE4E9E6)),
                        const SizedBox(height: 14),
                        row('Amount you get', 'UGX ${ugx(q.amount)}'),
                        const SizedBox(height: 14),
                        row(
                          'Interest · ${_rate(q)}% a month',
                          'UGX ${ugx(q.interest)}',
                        ),
                        const SizedBox(height: 14),
                        row(
                          'Fees',
                          q.fees == 0 ? 'None' : 'UGX ${ugx(q.fees)}',
                        ),
                        const SizedBox(height: 14),
                        if (q.weekly) ...[
                          row(
                            'Weekly payment',
                            'UGX ${ugx(q.payments.first.$2)}',
                          ),
                          const SizedBox(height: 14),
                          Text(
                            '${q.payments.length} payments, one every week. '
                            'First due ${shortDate(q.payments.first.$1)}. '
                            'You can also pay early.',
                            style: lwText(13, color: purple, height: 1.35),
                          ),
                        ] else
                          Text(
                            'Pay any amount, any time before this date.',
                            style: lwText(13, color: purple),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 8, 22, 8),
              child: _DarkButton(
                label: 'Review request',
                radius: 29,
                height: 58,
                onTap: widget.onNext,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String _rate(LoanQuote q) => q.monthlyRatePercent % 1 == 0
    ? q.monthlyRatePercent.toStringAsFixed(0)
    : q.monthlyRatePercent.toString();

/// Header used on B3 and B4: white round back button, title, "3 of 4" and a
/// thin progress line.
class _LegacyHeader extends StatelessWidget {
  const _LegacyHeader({required this.step, required this.onBack});

  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 52),
          child: Padding(
            padding: const EdgeInsets.only(left: 16, right: 22),
            child: Row(
              children: [
                LwPressable(
                  onTap: onBack,
                  child: Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: c.surface,
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: LwSvg(
                      'chev_left_22',
                      width: 22,
                      height: 22,
                      color: c.ink,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Get money',
                    style: lwText(
                      17,
                      weight: FontWeight.w600,
                      color: c.ink,
                      height: 1.35,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '$step of 4',
                  style: lwText(
                    14,
                    weight: FontWeight.w500,
                    color: context.c(0x554B5E),
                  ),
                ),
              ],
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(22, 4, 22, 0),
          child: LayoutBuilder(
            builder: (context, box) => Stack(
              children: [
                Container(
                  height: 4,
                  decoration: BoxDecoration(
                    color: context.c(0xECE5EF),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                AnimatedContainer(
                  duration: const Duration(milliseconds: 300),
                  width: box.maxWidth * step / 4,
                  height: 4,
                  decoration: BoxDecoration(
                    color: _purpleBar,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// B4 "Review your request".
class BorrowReviewScreen extends StatefulWidget {
  const BorrowReviewScreen({
    super.key,
    required this.flow,
    required this.payoutLabel,
    required this.onBack,
    required this.onAgreement,
    required this.onConfirm,
  });

  final BorrowFlow flow;

  /// "MTN 0772 123 456"
  final String payoutLabel;
  final VoidCallback onBack;
  final VoidCallback onAgreement;
  final VoidCallback onConfirm;

  @override
  State<BorrowReviewScreen> createState() => _BorrowReviewScreenState();
}

class _BorrowReviewScreenState extends State<BorrowReviewScreen> {
  bool _legal = false;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final f = widget.flow;
    final q = f.quote;
    final purple = _inkPurple(context);
    Widget detail(String k, String v, {bool last = false}) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        border: last
            ? null
            : Border(bottom: BorderSide(color: context.c(0xECEFED))),
      ),
      child: LayoutBuilder(
        builder: (context, box) => Row(
          children: [
            Expanded(
              child: Text(k, style: lwText(15, color: purple, height: 1.35)),
            ),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
              child: Text(
                v,
                textAlign: TextAlign.end,
                style: lwText(
                  15,
                  weight: FontWeight.w600,
                  color: c.ink,
                  height: 1.35,
                ),
              ),
            ),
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
            _LegacyHeader(step: 4, onBack: widget.onBack),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(22, 18, 22, 12),
                children: [
                  Text(
                    'Review your request',
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      vertical: 20,
                      horizontal: 20,
                    ),
                    decoration: BoxDecoration(
                      color: context.c(0xF1E5F6),
                      borderRadius: BorderRadius.circular(22),
                    ),
                    child: Column(
                      children: [
                        Text(
                          'Amount requested',
                          style: lwText(
                            13,
                            weight: FontWeight.w500,
                            color: purple,
                            height: 1.35,
                          ),
                        ),
                        const SizedBox(height: 4),
                        TweenAnimationBuilder<double>(
                          tween: Tween(begin: 0, end: q.amount.toDouble()),
                          duration: const Duration(milliseconds: 700),
                          curve: Curves.easeOutCubic,
                          builder: (_, v, _) => FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              'UGX ${ugx(v.round())}',
                              style: lwText(
                                32,
                                weight: FontWeight.w700,
                                color: c.ink,
                                height: 1.35,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Payout to ${widget.payoutLabel}',
                          textAlign: TextAlign.center,
                          style: lwText(
                            13,
                            color: context.c(0x554B5E),
                            height: 1.35,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Container(height: 1, color: context.c(0xECE5EF)),
                        const SizedBox(height: 4),
                        LayoutBuilder(
                          builder: (context, box) => Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Total to repay',
                                      style: lwText(
                                        12,
                                        weight: FontWeight.w500,
                                        color: purple,
                                        height: 1.35,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      'UGX ${ugx(q.total)}',
                                      style: lwText(
                                        17,
                                        weight: FontWeight.w700,
                                        color: c.ink,
                                        height: 1.35,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              ConstrainedBox(
                                constraints: BoxConstraints(
                                  maxWidth: box.maxWidth * 0.45,
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      'Repay by',
                                      textAlign: TextAlign.end,
                                      style: lwText(
                                        12,
                                        weight: FontWeight.w500,
                                        color: purple,
                                        height: 1.35,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      shortDate(q.dueDate),
                                      textAlign: TextAlign.end,
                                      style: lwText(
                                        17,
                                        weight: FontWeight.w700,
                                        color: c.ink,
                                        height: 1.35,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 13),
                  Container(
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Column(
                      children: [
                        detail(
                          'Interest (${_rate(q)}% a month)',
                          'UGX ${ugx(q.interest)}',
                        ),
                        detail(
                          'Fees',
                          q.fees == 0 ? 'None' : 'UGX ${ugx(q.fees)}',
                        ),
                        if (q.weekly)
                          detail(
                            'Weekly payments',
                            '${q.payments.length} × UGX ${ugx(q.payments.first.$2)}',
                          ),
                        detail('Purpose', f.purpose ?? ''),
                        detail('Lender', 'LendWise Ltd', last: true),
                      ],
                    ),
                  ),
                  const SizedBox(height: 13),
                  LwPressable(
                    onTap: widget.onAgreement,
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 56),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: context.c(0xDDE3E0),
                          width: 1.5,
                        ),
                      ),
                      child: Row(
                        children: [
                          const LwSvg('icon_doc_22', width: 22, height: 22),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              'Draft loan agreement',
                              style: lwText(
                                15,
                                weight: FontWeight.w600,
                                color: c.ink,
                                height: 1.35,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Read',
                            style: lwText(
                              14,
                              weight: FontWeight.w700,
                              color: purple,
                              height: 1.35,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 0, 22, 8),
              child: Column(
                children: [
                  Semantics(
                    checked: _legal,
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => setState(() => _legal = !_legal),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            width: 22,
                            height: 22,
                            decoration: BoxDecoration(
                              color: _legal ? _purpleBar : Colors.transparent,
                              borderRadius: BorderRadius.circular(6),
                              border: _legal
                                  ? null
                                  : Border.all(color: c.inkHint, width: 1.5),
                            ),
                            alignment: Alignment.center,
                            child: _legal
                                ? const LwSvg(
                                    'tick_white_14',
                                    width: 14,
                                    height: 14,
                                  )
                                : null,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              'I will not use this loan for anything illegal.',
                              style: lwText(
                                14,
                                weight: FontWeight.w500,
                                color: c.ink,
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  LwButton(
                    label: 'Continue',
                    height: 58,
                    radius: 29,
                    fontSize: 17,
                    onPressed: _legal ? widget.onConfirm : null,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}


/// "1 week", "3 weeks", or "30 days" when the period is not whole weeks.
String _period(int days) => days % 7 == 0
    ? '${days ~/ 7} ${days == 7 ? 'week' : 'weeks'}'
    : '$days days';

String _rangeLabel(int lo, int hi) =>
    lo % 7 == 0 && hi % 7 == 0 ? '${lo ~/ 7} to ${hi ~/ 7} weeks' : '$lo to $hi days';
