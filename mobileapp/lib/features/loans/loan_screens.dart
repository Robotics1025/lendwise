import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import '../dashboard/home_screen.dart';
import '../dashboard/loan_widgets.dart';
import '../repayment/repayment_screens.dart';

(String, Tone) loanStatus(Map<String, dynamic> loan) =>
    switch (loan['status']) {
      'awaiting_payout' => ('On the way', Tone.neutral),
      'payout_failed' => ('Not sent', Tone.danger),
      'repaid' => ('Repaid', Tone.positive),
      _ =>
        (loan['days_overdue'] as int? ?? 0) > 0
            ? ('Overdue', Tone.danger)
            : ('Active', Tone.positive),
    };

Map<String, dynamic>? _loanIn(AppState state, String id) {
  for (final loan in state.loans) {
    if (loan['id'] == id) return loan;
  }
  return null;
}

/// Current and past loans.
class LoansScreen extends StatefulWidget {
  final AppState appState;
  const LoansScreen({super.key, required this.appState});

  @override
  State<LoansScreen> createState() => _LoansScreenState();
}

class _LoansScreenState extends State<LoansScreen> {
  String? _error;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      await widget.appState.refreshLoans();
      if (mounted) setState(() => _error = null);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  Widget _card(Map<String, dynamic> loan) {
    final (label, tone) = loanStatus(loan);
    final open = loan['status'] != 'repaid';
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: LwCard(
        key: ValueKey('loan-${loan['id']}'),
        onTap: () => context.push('/loans/${loan['id']}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    shillings(loan['principal']),
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 21,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                StatusChip(label, tone: tone),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              open
                  ? '${shillings(loan['balance'])} left · ${loanHeadline(loan)}'
                  : 'Borrowed ${shortDate(loan['accepted_at'])} · closed ${shortDate(loan['closed_at'])}',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
          ],
        ),
      ),
    );
  }

  Widget _heading(String text) => Padding(
    padding: const EdgeInsets.only(top: 8, bottom: 12),
    child: Text(
      text,
      style: TextStyle(
        color: context.lw.textMuted,
        fontSize: 15,
        fontWeight: FontWeight.w700,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final loans = widget.appState.loans;
      final current = loans.where((l) => l['status'] != 'repaid').toList();
      final past = loans.where((l) => l['status'] == 'repaid').toList();
      return DetailPage(
        title: 'My loans',
        onRefresh: _refresh,
        actions: [
          IconButton(
            tooltip: 'Transactions',
            icon: Icon(LucideIcons400.arrowLeftRight, color: context.lw.text),
            onPressed: () => context.push('/transactions'),
          ),
        ],
        children: [
          if (_error != null) ErrorLine(_error),
          if (loans.isEmpty)
            EmptyState(
              icon: LucideIcons400.wallet,
              title: 'No loans yet',
              body: 'Loans you take with LendWise will be listed here.',
              action: PrimaryButton(
                label: 'Draw now',
                onPressed: () => startBorrowing(context, widget.appState),
              ),
            ),
          if (current.isNotEmpty) ...[
            _heading('CURRENT'),
            for (final loan in current) _card(loan),
          ],
          if (past.isNotEmpty) ...[
            _heading('PAST'),
            for (final loan in past) _card(loan),
          ],
        ],
      );
    },
  );
}

/// Every payout and repayment across all loans, newest first.
List<(Map<String, dynamic> loan, Map<String, dynamic> payment)> allPayments(
  List<Map<String, dynamic>> loans,
) {
  final rows = [
    for (final loan in loans)
      for (final payment in paymentsOf(loan)) (loan, payment),
  ];
  rows.sort(
    (a, b) => '${b.$2['created_at']}'.compareTo('${a.$2['created_at']}'),
  );
  return rows;
}

class TransactionsScreen extends StatefulWidget {
  final AppState appState;
  const TransactionsScreen({super.key, required this.appState});

  @override
  State<TransactionsScreen> createState() => _TransactionsScreenState();
}

class _TransactionsScreenState extends State<TransactionsScreen> {
  String? _error;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      await widget.appState.refreshLoans();
      if (mounted) setState(() => _error = null);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final rows = allPayments(widget.appState.loans);
      return DetailPage(
        title: 'Transactions',
        subtitle: 'Money sent to you and your repayments.',
        onRefresh: _refresh,
        children: [
          if (_error != null) ErrorLine(_error),
          if (rows.isEmpty)
            const EmptyState(
              icon: LucideIcons400.arrowLeftRight,
              title: 'No transactions yet',
              body: 'Payouts and repayments appear here as they happen.',
            ),
          for (final (loan, payment) in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: LwCard(
                key: ValueKey('payment-${payment['id']}'),
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 14,
                ),
                onTap: payment['status'] == 'succeeded'
                    ? () => context.push(
                        '/loans/${loan['id']}/receipt/${payment['id']}',
                      )
                    : () => context.push('/loans/${loan['id']}'),
                child: Builder(
                  builder: (context) {
                    // Money in is green with +, money out is red with a minus.
                    final payout = payment['kind'] == 'payout';
                    final flow = payout
                        ? context.lw.brandGreenText
                        : context.lw.danger;
                    return Row(
                      children: [
                        CircleAvatar(
                          radius: 21,
                          backgroundColor: flow.withValues(
                            alpha: context.isDark ? 0.18 : 0.10,
                          ),
                          child: Icon(
                            payout
                                ? LucideIcons400.arrowDownLeft
                                : LucideIcons400.arrowUpRight,
                            color: flow,
                            size: 20,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                payout ? 'Loan received' : 'Repayment',
                                style: TextStyle(
                                  color: context.lw.text,
                                  fontSize: 16,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              Text(
                                dateTime(payment['created_at']),
                                style: TextStyle(
                                  color: context.lw.textMuted,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '${payout ? '+' : '\u2212'}${shillings(payment['amount'])}',
                              style: TextStyle(
                                color: payment['status'] == 'failed'
                                    ? context.lw.textMuted
                                    : flow,
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 4),
                            StatusChip(
                              paymentLabel(payment['status']),
                              tone: paymentTone(payment['status']),
                            ),
                          ],
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
        ],
      );
    },
  );
}

Widget _point(BuildContext context, IconData icon, String title, String body) =>
    Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(
            radius: 19,
            backgroundColor: context.toneWash(Tone.positive),
            child: Icon(icon, color: context.lw.brandGreenText, size: 19),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  body,
                  style: TextStyle(
                    color: context.lw.textMuted,
                    fontSize: 15,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );

/// What an overdue payment means and how to sort it out. Plain, respectful words.
class OverdueScreen extends StatelessWidget {
  final AppState appState;
  final String loanId;
  const OverdueScreen({
    super.key,
    required this.appState,
    required this.loanId,
  });

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) {
      final loan = _loanIn(appState, loanId);
      if (loan == null) {
        appState.loadLoan(loanId).ignore();
        return const DetailPage(
          title: 'Overdue payment',
          children: [LoadingView()],
        );
      }
      final days = loan['days_overdue'] as int? ?? 0;
      return DetailPage(
        title: 'Overdue payment',
        subtitle: 'Life happens. Here is where things stand and what helps.',
        bottom: loan['status'] == 'active'
            ? PrimaryButton(
                label: 'Repay now',
                onPressed: () => showRepaySheet(context, appState, loan),
              )
            : null,
        children: [
          LwCard(
            key: const ValueKey('overdue-summary'),
            color: context.toneWash(Tone.danger),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  days > 0 ? '$days days overdue' : 'Nothing overdue',
                  style: TextStyle(
                    color: context.lw.danger,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  shillings(loan['amount_overdue']),
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 32,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  'Total left on this loan: ${shillings(loan['balance'])}',
                  style: TextStyle(color: context.lw.textMuted, fontSize: 15),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          _point(
            context,
            LucideIcons400.smartphone,
            'How to pay',
            'Tap Repay now and approve the Mobile Money prompt on ${loan['pay_to']}. You can pay part of it now and the rest later.',
          ),
          _point(
            context,
            LucideIcons400.trendingUp,
            'Why it matters',
            'Late payments pause your limit from growing, and a long delay can lower it. Paying the overdue amount gets you back on track.',
          ),
          _point(
            context,
            LucideIcons400.messageCircleHeart,
            'Talk to us',
            'If you cannot pay right now, tell us early. We will look for a plan that works. We never contact your family or friends about your loan.',
          ),
          const SizedBox(height: 8),
          const ContactActions(subject: 'Help with an overdue payment'),
        ],
      );
    },
  );
}

/// When a payout could not be sent: what happens next, and how to reach us.
class PayoutHelpScreen extends StatelessWidget {
  final AppState appState;
  final String loanId;
  const PayoutHelpScreen({
    super.key,
    required this.appState,
    required this.loanId,
  });

  @override
  Widget build(BuildContext context) {
    final loan = _loanIn(appState, loanId);
    return DetailPage(
      title: 'We could not send your money',
      subtitle: 'Sorry about this. Nothing is owed on a loan until the money reaches you.',
      children: [
        if (loan != null) ...[
          LwCard(
            child: Column(
              children: [
                InfoRow('Amount', shillings(loan['amount_received'])),
                InfoRow('Mobile Money number', '${loan['pay_to']}'),
              ],
            ),
          ),
          const SizedBox(height: 24),
        ],
        _point(
          context,
          LucideIcons400.phoneCall,
          'Check your number',
          'Make sure your Mobile Money account is active and registered in your name.',
        ),
        _point(
          context,
          LucideIcons400.users,
          'Our team is on it',
          'We will contact you to send the money again or to correct your details.',
        ),
        const SizedBox(height: 8),
        const ContactActions(subject: 'My loan was not sent'),
      ],
    );
  }
}
