import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

/// An approved loan waiting for the borrower.
class LoanOffer {
  const LoanOffer({
    required this.amount,
    required this.interest,
    required this.dueDate,
    required this.payoutLabel,
    required this.network,
    required this.expiresAt,
    this.lateFeePercent = 0,
  });

  /// Percent of a missed weekly payment, charged once when it is missed (ADR 0033).
  final double lateFeePercent;

  final int amount;
  final int interest;
  final DateTime dueDate;

  /// "MTN 0772 123 456"
  final String payoutLabel;

  /// "MTN"
  final String network;
  final DateTime expiresAt;

  int get total => amount + interest;
}

/// O1 "Review your offer".
class OfferReviewScreen extends StatelessWidget {
  const OfferReviewScreen({
    super.key,
    required this.offer,
    required this.onBack,
    required this.onAgreement,
    required this.onAccept,
    required this.onDecline,
  });

  final LoanOffer offer;
  final VoidCallback onBack;
  final VoidCallback onAgreement;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final hh = offer.expiresAt.hour.toString().padLeft(2, '0');
    final mm = offer.expiresAt.minute.toString().padLeft(2, '0');
    final day = shortDate(offer.expiresAt).replaceAll(RegExp(r' \d{4}$'), '');
    Widget term(String k, String v, {bool strong = false}) => LayoutBuilder(
      builder: (context, box) => Row(
        children: [
          Expanded(
            child: Text(
              k,
              style: lwText(
                14,
                weight: strong ? FontWeight.w700 : FontWeight.w400,
                color: strong ? c.ink : c.inkSoft,
              ),
            ),
          ),
          const SizedBox(width: 12),
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
            child: Text(
              v,
              textAlign: TextAlign.end,
              style: lwText(
                strong ? 17 : 14,
                weight: FontWeight.w700,
                color: c.ink,
              ),
            ),
          ),
        ],
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 3, 20, 13),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  LwPressable(
                    onTap: onBack,
                    child: Container(
                      width: 44,
                      height: 44,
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
                      'Review your offer',
                      style: lwText(
                        18,
                        weight: FontWeight.w700,
                        color: c.ink,
                        height: 1.3,
                      ),
                    ),
                  ),
                ],
              ),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.only(top: 23, bottom: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        constraints: const BoxConstraints(minHeight: 142),
                        padding: const EdgeInsets.fromLTRB(18, 18, 18, 18),
                        decoration: BoxDecoration(
                          color: context.c(0xF0E6F5),
                          borderRadius: BorderRadius.circular(23),
                        ),
                        child: Stack(
                          children: [
                            const Positioned(
                              right: 6,
                              top: 0,
                              child: LwSvg('card_mark_22', width: 22, height: 22),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Padding(
                                  padding: const EdgeInsets.only(right: 32),
                                  child: Text(
                                    'Amount you’ll receive',
                                    style: lwText(
                                      14,
                                      weight: FontWeight.w500,
                                      color: c.inkSoft,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 7),
                                TweenAnimationBuilder<double>(
                                  tween: Tween(begin: 0, end: offer.amount.toDouble()),
                                  duration: const Duration(milliseconds: 700),
                                  curve: Curves.easeOutCubic,
                                  builder: (_, v, _) => FittedBox(
                                    fit: BoxFit.scaleDown,
                                    alignment: Alignment.centerLeft,
                                    child: Text(
                                      'UGX ${ugx(v.round())}',
                                      style: lwText(
                                        35,
                                        weight: FontWeight.w700,
                                        color: c.ink,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 11),
                                PayoutLine(
                                  offer.payoutLabel,
                                  text: 'Sent to ${offer.payoutLabel}',
                                  style: lwText(14, color: c.inkSoft),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 17),
                      Container(
                        padding: const EdgeInsets.fromLTRB(16, 18, 16, 18),
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: BorderRadius.circular(22),
                        ),
                        child: Column(
                          children: [
                            term('Interest', 'UGX ${ugx(offer.interest)}'),
                            if (offer.lateFeePercent > 0) ...[
                              const SizedBox(height: 22),
                              term('If a weekly payment is missed', '${_pct(offer.lateFeePercent)} of it, once'),
                            ],
                            const SizedBox(height: 22),
                            term('Due date', shortDate(offer.dueDate)),
                            const SizedBox(height: 14),
                            Container(height: 1, color: context.c(0xECE7EF)),
                            const SizedBox(height: 13),
                            term(
                              'Total to repay',
                              'UGX ${ugx(offer.total)}',
                              strong: true,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 17),
                      LwPressable(
                        onTap: onAgreement,
                        child: Container(
                          constraints: const BoxConstraints(minHeight: 47),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: c.surface,
                            borderRadius: BorderRadius.circular(18),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            'Read loan agreement',
                            textAlign: TextAlign.center,
                            style: lwText(
                              15,
                              weight: FontWeight.w700,
                              color: context.isDark
                                  ? const Color(0xFFDCB0F4)
                                  : const Color(0xFF612785),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 17),
                      Text(
                        'Offer expires $day at $hh:$mm.',
                        style: lwText(13, color: c.inkSoft),
                      ),
                    ],
                  ),
                ),
              ),
              LwButton(label: 'Accept offer', height: 54, onPressed: onAccept),
              const SizedBox(height: 11),
              LwButton(
                label: 'Decline offer',
                kind: LwButtonKind.secondary,
                height: 46,
                onPressed: onDecline,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// O3 "Accept this loan?" and O2 "Decline this offer?" sheets.
Future<bool> showOfferSheet(
  BuildContext context, {
  required String title,
  required String body,
  required String confirm,
  required String cancel,
  double height = 357,
  LoanOffer? offer,
}) async {
  if (offer != null) height = 490;
  final ok = await showLwSheet<bool>(context, (ctx) {
    final c = ctx.lw;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(22, 21, 22, 19),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            title,
            textAlign: TextAlign.center,
            style: lwText(22, weight: FontWeight.w700, color: c.ink),
          ),
          const SizedBox(height: 14),
          if (offer != null)
            _AcceptSummary(offer: offer)
          else
            Text(
              body,
              textAlign: TextAlign.center,
              style: lwText(14, color: c.inkSoft),
            ),
          const SizedBox(height: 20),
          LwButton(
            label: confirm,
            height: 48,
            onPressed: () => Navigator.of(ctx).pop(true),
          ),
          const SizedBox(height: 8),
          LwButton(
            label: cancel,
            kind: LwButtonKind.sheetSecondary,
            height: 38,
            onPressed: () => Navigator.of(ctx).pop(false),
          ),
        ],
      ),
    );
  });
  return ok ?? false;
}

/// The figures a borrower agrees to, large enough to read before tapping Accept.
class _AcceptSummary extends StatelessWidget {
  const _AcceptSummary({required this.offer});

  final LoanOffer offer;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark ? const Color(0xFFE0B3F7) : const Color(0xFF65258A);
    final soft = c.inkSoft;
    Widget row(String label, String value, {bool strong = false}) => Padding(
      padding: const EdgeInsets.only(top: 10),
      child: LayoutBuilder(
        builder: (context, box) => Row(
          children: [
            Expanded(child: Text(label, style: lwText(14, color: soft, height: 1.3))),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: lwText(
                  strong ? 17 : 15,
                  weight: strong ? FontWeight.w700 : FontWeight.w600,
                  color: c.ink,
                  height: 1.3,
                ),
              ),
            ),
          ],
        ),
      ),
    );
    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
          decoration: BoxDecoration(
            color: c.lavender,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            children: [
              Text('You get', style: lwText(13, weight: FontWeight.w600, color: soft, height: 1.3)),
              const SizedBox(height: 4),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  'UGX ${ugx(offer.amount)}',
                  style: lwText(34, weight: FontWeight.w800, color: purple, height: 1.15),
                ),
              ),
              const SizedBox(height: 4),
              PayoutLine(
                offer.payoutLabel,
                text: 'to ${offer.payoutLabel}',
                center: true,
                style: lwText(13, color: soft, height: 1.3),
              ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        row('Interest', 'UGX ${ugx(offer.interest)}'),
        if (offer.lateFeePercent > 0)
          row('Missed weekly payment', '${_pct(offer.lateFeePercent)} of it, once'),
        row('Repay by', shortDate(offer.dueDate)),
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Container(height: 1, color: context.c(0xEBE2ED)),
        ),
        row('Total to repay', 'UGX ${ugx(offer.total)}', strong: true),
      ],
    );
  }
}

/// "2%" or "2.5%".
String _pct(double v) => '${v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString()}%';
