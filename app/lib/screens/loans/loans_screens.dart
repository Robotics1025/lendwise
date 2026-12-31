import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';
import '../home/floating_nav.dart';

/// One loan as the borrower sees it.
/// Where a loan is: the payout is being sent, it failed, it is running, or it is closed.
enum LoanStage { sending, notSent, active, closed }

class Loan {
  const Loan({
    required this.reference,
    required this.amount,
    required this.interest,
    required this.repaid,
    required this.dueDate,
    required this.startDate,
    required this.payoutLabel,
    required this.purpose,
    this.payments = const [],
    this.overdue = false,
    this.closedOnTime,
    this.nextDueAmount,
    this.stage = LoanStage.active,
    this.archived = false,
  });

  final LoanStage stage;

  /// True for failed payouts superseded by a newer loan or application.
  final bool archived;

  /// Only a loan whose money has landed can be repaid.
  bool get repayable => stage == LoanStage.active && !paid;

  /// Money not yet received: nothing is owed until it lands.
  bool get awaitingMoney =>
      stage == LoanStage.sending || (stage == LoanStage.notSent && !archived);

  /// Whether this loan belongs under Completed instead of In progress.
  bool get isClosed => paid || stage == LoanStage.closed || archived;

  /// A short reference for people: the first 8 characters of the id.
  String get shortRef {
    final r = reference.replaceAll('-', '');
    return r.length > 8 ? 'LN-${r.substring(0, 8).toUpperCase()}' : reference;
  }

  /// What is due by [dueDate] (this week's payment on a weekly loan), from the API.
  final int? nextDueAmount;

  final String reference;
  final int amount;
  final int interest;
  final int repaid;
  final DateTime dueDate;
  final DateTime startDate;
  final String payoutLabel;
  final String purpose;
  final List<LoanMove> payments;
  final bool overdue;

  /// Set once the loan is fully repaid: whether it was on time.
  final bool? closedOnTime;

  int get total => amount + interest;
  int get left => (total - repaid).clamp(0, total);
  bool get paid => left == 0;
}

/// A movement of money: a payout or a repayment.
class LoanMove {
  const LoanMove({
    required this.incoming,
    required this.amount,
    required this.date,
    required this.detail,
  });

  final bool incoming;
  final int amount;
  final DateTime date;

  /// "MTN 0772 123 456", "Visa ··1234" or "LN-2026-0412".
  final String detail;
}

enum _Tab { inProgress, overdue, completed }

/// L0–L5: "My loans" with the balance summary and three tabs.
class MyLoansScreen extends StatefulWidget {
  const MyLoansScreen({
    super.key,
    required this.loans,
    required this.onPay,
    required this.onDetails,
  });

  final List<Loan> loans;
  final ValueChanged<Loan> onPay;
  final ValueChanged<Loan> onDetails;

  @override
  State<MyLoansScreen> createState() => _MyLoansScreenState();
}

class _MyLoansScreenState extends State<MyLoansScreen> {
  _Tab _tab = _Tab.inProgress;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final open = widget.loans.where((l) => !l.isClosed).toList();
    final overdue = open.where((l) => l.overdue && l.repayable).toList();
    final done = widget.loans.where((l) => l.isClosed).toList();
    // Only money already received is owed.
    final totalToPay = open.where((l) => l.repayable).fold<int>(0, (s, l) => s + l.left);
    final overdueSum = overdue.fold<int>(0, (s, l) => s + l.left);
    final coming =
        open.where((l) => l.stage == LoanStage.sending).fold<int>(0, (s, l) => s + l.amount);
    // Nothing owed yet, only money on its way: say so instead of "UGX 0 to pay".
    final onlyComing = totalToPay == 0 && coming > 0;
    final muted = context.c(0x665A6E);
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    Widget stat(String k, String v) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          k,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: lwText(11, weight: FontWeight.w500, color: muted),
        ),
        const SizedBox(height: 4),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(
            v,
            style: lwText(13, weight: FontWeight.w700, color: purple),
          ),
        ),
      ],
    );
    final list = switch (_tab) {
      _Tab.inProgress => open,
      _Tab.overdue => overdue,
      _Tab.completed => done,
    };
    return Scaffold(
      backgroundColor: context.c(0xF3F1F4),
      extendBody: true,
      bottomNavigationBar: const FloatingNav(current: NavTab.loans),
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: EdgeInsets.fromLTRB(
            20,
            8,
            20,
            120 + MediaQuery.paddingOf(context).bottom,
          ),
          children: [
            Text(
              'My loans',
              style: lwText(
                30,
                weight: FontWeight.w700,
                color: context.c(0x101814),
                height: 1.3,
              ),
            ),
            const SizedBox(height: 15),
            Container(
              constraints: const BoxConstraints(minHeight: 134),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 13),
              decoration: BoxDecoration(
                color: context.c(0xEFE2F7),
                borderRadius: BorderRadius.circular(19),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    onlyComing ? 'On the way to you' : 'Total to pay',
                    style: lwText(13, weight: FontWeight.w500, color: muted),
                  ),
                  const SizedBox(height: 2),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      'UGX ${ugx(onlyComing ? coming : totalToPay)}',
                      style: lwText(31, weight: FontWeight.w700, color: c.ink),
                    ),
                  ),
                  const SizedBox(height: 5),
                  Row(
                    children: [
                      Expanded(
                        flex: 132,
                        child: Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: onlyComing
                              ? stat('Repay later', 'UGX ${ugx(open.where((l) => l.awaitingMoney).fold<int>(0, (s, l) => s + l.total))}')
                              : stat('In progress', 'UGX ${ugx(totalToPay)}'),
                        ),
                      ),
                      Expanded(
                        flex: 124,
                        child: Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: stat('Overdue', 'UGX ${ugx(overdueSum)}'),
                        ),
                      ),
                      Expanded(
                        flex: 62,
                        child: stat('Loans', '${widget.loans.length}'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 15),
            Container(
              constraints: const BoxConstraints(minHeight: 44),
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  for (final (t, label) in [
                    (_Tab.inProgress, 'In progress'),
                    (_Tab.overdue, 'Overdue'),
                    (_Tab.completed, 'Completed'),
                  ])
                    Expanded(
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => setState(() => _tab = t),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOutCubic,
                          constraints: const BoxConstraints(minHeight: 36),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: _tab == t
                                ? (context.isDark
                                      ? const Color(0xFFF6F1F8)
                                      : const Color(0xFF171419))
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: lwText(
                              13,
                              weight: FontWeight.w500,
                              color: _tab == t
                                  ? (context.isDark
                                        ? const Color(0xFF171419)
                                        : Colors.white)
                                  : c.ink,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 220),
              child: KeyedSubtree(
                key: ValueKey(_tab),
                child: list.isEmpty
                    ? _Empty(tab: _tab)
                    : Column(
                        children: [
                          for (final l in list)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: _tab == _Tab.completed
                                  ? _PastLoanCard(
                                      loan: l,
                                      onTap: () => widget.onDetails(l),
                                    )
                                  : _ActiveLoanCard(
                                      loan: l,
                                      onPay: () => widget.onPay(l),
                                      onDetails: () => widget.onDetails(l),
                                    ),
                            ),
                        ],
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActiveLoanCard extends StatelessWidget {
  const _ActiveLoanCard({
    required this.loan,
    required this.onPay,
    required this.onDetails,
  });

  final Loan loan;
  final VoidCallback onPay;
  final VoidCallback onDetails;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final muted = context.c(0x665A6E);
    final (badgeBg, badgeInk, badge) = switch (loan.stage) {
      LoanStage.sending => (context.c(0xEFE2F7), context.c(0x612785), 'Sending'),
      LoanStage.notSent => (context.c(0xFFE1E6), context.c(0x861A38), 'Not sent'),
      _ when loan.overdue => (context.c(0xFFE1E6), context.c(0x861A38), 'Overdue'),
      _ => (context.c(0xFFF1BB), context.c(0x594000), 'In progress'),
    };
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 11),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(19),
      ),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  loan.stage == LoanStage.sending
                      ? 'Money on the way to you'
                      : loan.stage == LoanStage.notSent
                          ? 'Transfer did not go through'
                          : 'Due ${shortDate(loan.dueDate)}',
                  style: lwText(12, weight: FontWeight.w500, color: muted),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                constraints: const BoxConstraints(minWidth: 90, minHeight: 23),
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 3,
                ),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: Text(
                  badge,
                  style: lwText(11, weight: FontWeight.w500, color: badgeInk),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Container(
                width: 43,
                height: 43,
                decoration: BoxDecoration(
                  color: context.c(0xF0E6F5),
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: const LwSvg('loan_doc', width: 21, height: 21),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Loan ${loan.shortRef}',
                      style: lwText(14, weight: FontWeight.w700, color: c.ink),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      loan.stage == LoanStage.sending
                          ? 'You’ll receive'
                          : loan.stage == LoanStage.notSent
                              ? 'Nothing owed'
                              : 'Left to repay',
                      style: lwText(12, weight: FontWeight.w500, color: muted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                'UGX ${ugx(loan.awaitingMoney ? loan.amount : loan.left)}',
                style: lwText(15, weight: FontWeight.w700, color: c.ink),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              if (loan.awaitingMoney)
                Expanded(
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 34),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: context.c(0xF0EDF1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    alignment: Alignment.center,
                    child: LayoutBuilder(
                      builder: (context, box) {
                        final label = loan.stage == LoanStage.sending
                            ? 'Repay after it lands'
                            : 'We are fixing the transfer';
                        final style = lwText(13, weight: FontWeight.w500, color: muted);
                        return Text(
                          label,
                          textAlign: _alignIfWrapped(
                            context,
                            label,
                            style,
                            box.maxWidth,
                            TextAlign.center,
                          ),
                          style: style,
                        );
                      },
                    ),
                  ),
                )
              else
              Expanded(
                child: LwPressable(
                  onTap: onPay,
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 34),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: context.isDark
                          ? const Color(0xFF9B50C9)
                          : const Color(0xFF171419),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      'Pay',
                      textAlign: TextAlign.center,
                      style: lwText(
                        13,
                        weight: FontWeight.w500,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 9),
              LwPressable(
                onTap: onDetails,
                child: Container(
                  constraints: const BoxConstraints(minWidth: 85, minHeight: 34),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: context.c(0xE6DDE9)),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    'Details',
                    style: lwText(13, weight: FontWeight.w500, color: c.ink),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PastLoanCard extends StatelessWidget {
  const _PastLoanCard({required this.loan, required this.onTap});

  final Loan loan;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    final fmt = DateFormat('d MMM');
    final notSent = loan.stage == LoanStage.notSent;
    final muted = context.c(0x665A6E);
    return LwPressable(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(19),
        ),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: notSent ? context.c(0xF0EDF1) : const Color(0x24612785),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: notSent
                  ? Icon(Icons.history_rounded, size: 20, color: muted)
                  : LwSvg('past_check', width: 20, height: 20, color: purple),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'UGX ${ugx(loan.amount)}',
                    style: lwText(
                      17,
                      weight: FontWeight.w700,
                      color: context.c(0x101814),
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    notSent
                        ? '${fmt.format(loan.startDate)} · Nothing owed'
                        : '${fmt.format(loan.startDate)} → ${shortDate(loan.dueDate)}',
                    style: lwText(12, color: notSent ? muted : purple, height: 1.3),
                  ),
                  const SizedBox(height: 3),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: notSent ? context.c(0xF0EDF1) : context.c(0xEFE3F4),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      notSent
                          ? 'Not sent · Archived'
                          : loan.closedOnTime == false
                              ? 'Late'
                              : 'On time',
                      style: lwText(
                        12,
                        weight: FontWeight.w700,
                        color: notSent ? muted : purple,
                        height: 1.3,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            LwSvg('past_chev', width: 18, height: 18, color: notSent ? muted : purple),
          ],
        ),
      ),
    );
  }
}

/// "No loans in progress" with the wallet illustration.
class _Empty extends StatelessWidget {
  const _Empty({required this.tab});

  final _Tab tab;

  @override
  Widget build(BuildContext context) {
    final (title, body) = switch (tab) {
      _Tab.inProgress => (
        'No loans in progress',
        'Your active loans will appear here.',
      ),
      _Tab.overdue => ('No overdue loans', 'You have no overdue payments.'),
      _Tab.completed => (
        'No completed loans',
        'Loans you’ve fully repaid will appear here.',
      ),
    };
    return Padding(
      padding: const EdgeInsets.only(top: 20, bottom: 18),
      child: Column(
        children: [
          TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: const Duration(milliseconds: 900),
            builder: (_, t, _) {
              double seg(double a, double b) => Curves.easeOutBack.transform(
                ((t - a) / (b - a)).clamp(0.0, 1.0),
              );
              return SizedBox(
                width: 120,
                height: 120,
                child: Stack(
                  children: [
                    Positioned(
                      left: 8,
                      top: 10,
                      child: Transform.scale(
                        scale: 0.6 + 0.4 * seg(0, 0.4),
                        child: LwSvg(
                          'empty_blob',
                          width: 104,
                          height: 104,
                          color: context.isDark
                              ? const Color(0xFF2B2531)
                              : null,
                        ),
                      ),
                    ),
                    Positioned(
                      left: 32.75,
                      top: 26.75 + 10 * (1 - seg(0.2, 0.6)),
                      child: Opacity(
                        opacity: seg(0.2, 0.5).clamp(0, 1),
                        child: const LwSvg(
                          'empty_note',
                          width: 54.5,
                          height: 36.5,
                        ),
                      ),
                    ),
                    Positioned(
                      left: 52.75,
                      top: 37.75,
                      child: Transform.scale(
                        scale: seg(0.45, 0.75),
                        child: const LwSvg(
                          'empty_note_mark',
                          width: 14.5,
                          height: 14.5,
                        ),
                      ),
                    ),
                    Positioned(
                      left: 24,
                      top: 48 + 12 * (1 - seg(0.3, 0.7)),
                      child: const LwSvg('empty_wallet', width: 72, height: 46),
                    ),
                    Positioned(
                      left: 68,
                      top: 62 + 12 * (1 - seg(0.3, 0.7)),
                      child: const LwSvg('empty_flap', width: 30, height: 18),
                    ),
                    Positioned(
                      left: 74.5,
                      top: 67.5 + 12 * (1 - seg(0.3, 0.7)),
                      child: const LwSvg('empty_clasp', width: 7, height: 7),
                    ),
                  ],
                ),
              );
            },
          ),
          const SizedBox(height: 12),
          Text(
            title,
            textAlign: TextAlign.center,
            style: lwText(
              22,
              weight: FontWeight.w700,
              color: context.c(0x101814),
              height: 1.3,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            body,
            textAlign: TextAlign.center,
            style: lwText(
              15,
              color: context.isDark
                  ? const Color(0xFFDCB0F4)
                  : const Color(0xFF612785),
              height: 1.3,
            ),
          ),
        ],
      ),
    );
  }
}

/// L2 "Loan detail".
class LoanDetailScreen extends StatelessWidget {
  const LoanDetailScreen({
    super.key,
    required this.loan,
    required this.onBack,
    required this.onAgreement,
    required this.onStatement,
    required this.onRepay,
  });

  final Loan loan;
  final VoidCallback onBack;
  final VoidCallback onAgreement;
  final VoidCallback onStatement;
  final VoidCallback onRepay;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink2 = c.inkSoft;
    final progress = loan.total == 0 ? 0.0 : loan.repaid / loan.total;
    final dueDay = DateFormat('d MMM').format(loan.dueDate);
    Widget heading(String t) => Padding(
      padding: const EdgeInsets.only(top: 18, bottom: 18),
      child: Text(
        t,
        style: lwText(13, weight: FontWeight.w700, color: c.ink, height: 1.3),
      ),
    );
    Widget payRow(
      String icon,
      String title,
      String sub,
      String chip,
      bool last,
    ) => Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        border: last
            ? null
            : Border(bottom: BorderSide(color: context.c(0xE4E9E6))),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: context.c(0xF0EDF1),
              borderRadius: BorderRadius.circular(14),
            ),
            alignment: Alignment.center,
            child: LwSvg(
              icon,
              width: 22,
              height: 22,
              color: context.c(0x554B5E),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: lwText(
                    16,
                    weight: FontWeight.w600,
                    color: c.ink,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: 2),
                Text(sub, style: lwText(13, color: ink2, height: 1.3)),
              ],
            ),
          ),
          const SizedBox(width: 4),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: context.c(0xF0EDF1),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              chip,
              style: lwText(
                13,
                weight: FontWeight.w600,
                color: context.c(0x554B5E),
                height: 1.3,
              ),
            ),
          ),
        ],
      ),
    );
    Widget detail(String k, String v) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 5.5),
      child: LayoutBuilder(
        builder: (context, box) {
          final valueStyle = lwText(
            15,
            weight: FontWeight.w600,
            color: c.ink,
            height: 1.3,
          );
          final maxValueWidth = box.maxWidth * 0.6;
          return Row(
            children: [
              Expanded(
                child: Text(k, style: lwText(15, color: ink2, height: 1.3)),
              ),
              const SizedBox(width: 12),
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: maxValueWidth),
                child: Text(
                  v,
                  textAlign: _alignIfWrapped(
                    context,
                    v,
                    valueStyle,
                    maxValueWidth,
                    TextAlign.end,
                  ),
                  style: valueStyle,
                ),
              ),
            ],
          );
        },
      ),
    );
    Widget docButton(
      String icon,
      double size,
      String label,
      VoidCallback onTap, {
      bool bold = false,
    }) => Expanded(
      child: LwPressable(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 44),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              LwSvg(icon, width: size, height: size, color: c.ink),
              SizedBox(width: bold ? 6 : 8),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: lwText(
                    bold ? 14 : 15,
                    weight: bold ? FontWeight.w700 : FontWeight.w600,
                    color: c.ink,
                    height: 1.3,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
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
                          loan.shortRef,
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
                  const SizedBox(height: 18),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 22,
                    ),
                    decoration: BoxDecoration(
                      color: LwColors.purple,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          loan.awaitingMoney ? 'Money on the way' : 'Left to repay',
                          style: lwText(
                            14,
                            weight: FontWeight.w500,
                            color: const Color(0xFFF7EAFE),
                            height: 1.3,
                          ),
                        ),
                        const SizedBox(height: 8),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerLeft,
                          child: Text(
                            'UGX ${ugx(loan.awaitingMoney ? loan.amount : loan.left)}',
                            style: lwText(
                              34,
                              weight: FontWeight.w700,
                              color: Colors.white,
                              height: 1.3,
                            ),
                          ),
                        ),
                        if (!loan.awaitingMoney) ...[
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(4),
                          child: SizedBox(
                            height: 8,
                            child: Stack(
                              children: [
                                Container(color: const Color(0xFFB06AD7)),
                                TweenAnimationBuilder<double>(
                                  tween: Tween(begin: 0, end: progress),
                                  duration: const Duration(milliseconds: 800),
                                  curve: Curves.easeOutCubic,
                                  builder: (_, p, _) => FractionallySizedBox(
                                    widthFactor: p,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        color: LwColors.yellow,
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        ],
                        const SizedBox(height: 8),
                        Text(
                          loan.awaitingMoney
                              ? 'To ${loan.payoutLabel} · repayments start once it lands'
                              : 'UGX ${ugx(loan.repaid)} of ${ugx(loan.total)} repaid · due $dueDay',
                          style: lwText(
                            13,
                            weight: FontWeight.w500,
                            color: const Color(0xFFF7EAFE),
                            height: 1.3,
                          ),
                        ),
                      ],
                    ),
                  ),
                  heading(loan.awaitingMoney ? 'WHAT HAPPENS NEXT' : 'PAYMENTS SO FAR'),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Column(
                      children: [
                        for (final p in loan.payments.where((p) => !p.incoming))
                          payRow(
                            'pay_check',
                            'You paid UGX ${ugx(p.amount)}',
                            '${shortDate(p.date)} · ${p.detail}',
                            'Paid',
                            false,
                          ),
                        if (loan.awaitingMoney) ...[
                          payRow(
                            'pay_clock',
                            'UGX ${ugx(loan.amount)} to you',
                            loan.stage == LoanStage.sending
                                ? 'Sending to ${loan.payoutLabel}'
                                : 'The transfer failed. Our team is on it.',
                            loan.stage == LoanStage.sending ? 'Sending' : 'Not sent',
                            false,
                          ),
                          payRow(
                            'pay_clock',
                            'Then repay UGX ${ugx(loan.total)}',
                            'Due dates start when the money lands',
                            'Later',
                            true,
                          ),
                        ] else if (!loan.paid)
                          payRow(
                            'pay_clock',
                            'UGX ${ugx(loan.left)} left',
                            'Pay any amount before ${shortDate(loan.dueDate)}',
                            'Open',
                            true,
                          ),
                      ],
                    ),
                  ),
                  heading('DETAILS'),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 12.5,
                    ),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Column(
                      children: [
                        detail('Borrowed', 'UGX ${ugx(loan.amount)}'),
                        detail('Interest', 'UGX ${ugx(loan.interest)}'),
                        detail(loan.awaitingMoney ? 'Sending to' : 'Sent to', loan.payoutLabel),
                        if (loan.purpose.isNotEmpty) detail('Purpose', loan.purpose),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      docButton('doc_18', 18, 'Loan agreement', onAgreement),
                      const SizedBox(width: 10),
                      docButton(
                        'doc_16',
                        16,
                        'Statement',
                        onStatement,
                        bold: true,
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (loan.repayable)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
                child: LwPressable(
                  onTap: onRepay,
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 56),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: context.isDark
                          ? const Color(0xFF9B50C9)
                          : const Color(0xFF18151C),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      'Repay',
                      textAlign: TextAlign.center,
                      style: lwText(
                        17,
                        weight: FontWeight.w600,
                        color: Colors.white,
                        height: 1.3,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// L3 "Money in and out", grouped by month.
class MoneyInOutScreen extends StatelessWidget {
  const MoneyInOutScreen({
    super.key,
    required this.moves,
    required this.onBack,
  });

  final List<LoanMove> moves;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    final sorted = [...moves]..sort((a, b) => b.date.compareTo(a.date));
    final groups = <String, List<LoanMove>>{};
    for (final m in sorted) {
      groups
          .putIfAbsent(
            DateFormat('MMMM y').format(m.date).toUpperCase(),
            () => [],
          )
          .add(m);
    }
    Widget row(LoanMove m, bool last) => Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        border: last
            ? null
            : Border(bottom: BorderSide(color: context.c(0xE4E9E6))),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: m.incoming
                  ? const Color(0x1F7832A1)
                  : const Color(0x1F612785),
              borderRadius: BorderRadius.circular(14),
            ),
            alignment: Alignment.center,
            child: LwSvg(
              m.incoming ? 'arrow_down_22' : 'arrow_up_22',
              width: 22,
              height: 22,
              color: purple,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  m.incoming ? 'Loan received' : 'You paid',
                  style: lwText(
                    16,
                    weight: FontWeight.w600,
                    color: c.ink,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${DateFormat('d MMM').format(m.date)} · ${m.detail}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: lwText(13, color: purple, height: 1.3),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            '${m.incoming ? '+' : '−'} UGX ${ugx(m.amount)}',
            style: lwText(
              15,
              weight: FontWeight.w700,
              color: m.incoming ? purple : c.ink,
              height: 1.3,
            ),
          ),
        ],
      ),
    );
    return Scaffold(
      backgroundColor: context.c(0xF3F1F4),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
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
                    'Money in and out',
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
            const SizedBox(height: 18),
            Text(
              'Money sent to you and your repayments.',
              style: lwText(15, color: purple, height: 1.3),
            ),
            for (final e in groups.entries) ...[
              const SizedBox(height: 18),
              Text(
                e.key,
                style: lwText(
                  13,
                  weight: FontWeight.w700,
                  color: purple,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 18),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Column(
                  children: [
                    for (final (i, m) in e.value.indexed)
                      row(m, i == e.value.length - 1),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Applies [wrappedAlign] only when text wraps past one line, avoiding
/// sub-pixel rounding shifts on single-line golden baselines.
TextAlign? _alignIfWrapped(
  BuildContext context,
  String text,
  TextStyle style,
  double maxWidth,
  TextAlign wrappedAlign,
) {
  final tp = TextPainter(
    text: TextSpan(text: text, style: style),
    textDirection: Directionality.of(context),
    textScaler: MediaQuery.textScalerOf(context),
    maxLines: 1,
  )..layout(maxWidth: maxWidth < 0 ? 0 : maxWidth);
  return tp.didExceedMaxLines ? wrappedAlign : null;
}
