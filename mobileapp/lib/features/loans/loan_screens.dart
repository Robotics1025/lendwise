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
/// One past item in My loans: a closed loan, a payout that failed, or an application that
/// never became a loan.
typedef _HistoryItem = ({
  String kind, // repaid | failed | declined | expired
  String title,
  Object? amount,
  String date,
  String route,
});

class LoansScreen extends StatefulWidget {
  final AppState appState;
  const LoansScreen({super.key, required this.appState});

  @override
  State<LoansScreen> createState() => _LoansScreenState();
}

class _LoansScreenState extends State<LoansScreen> {
  String? _error;
  int _tab = 0; // 0 current, 1 history
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      await Future.wait([
        widget.appState.refreshLoans(),
        widget.appState.refreshDashboard(),
      ]);
      if (mounted) setState(() => _error = null);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  List<_HistoryItem> _history(AppState state) {
    final items = <_HistoryItem>[
      for (final loan in state.loans)
        if (loan['status'] == 'repaid')
          (
            kind: 'repaid',
            title: 'Loan repaid',
            amount: loan['principal'],
            date: '${loan['closed_at'] ?? loan['accepted_at'] ?? ''}',
            route: '/loans/${loan['id']}',
          )
        else if (loan['status'] == 'payout_failed')
          (
            kind: 'failed',
            title: 'Payout failed',
            amount: loan['principal'],
            date: '${loan['accepted_at'] ?? ''}',
            route: '/loans/${loan['id']}/payout-help',
          ),
      for (final application in state.applications)
        if (application['status'] == 'rejected')
          (
            kind: 'declined',
            title: 'Not approved',
            amount: application['amount'],
            date: '${application['submitted_at'] ?? ''}',
            route: '/applications/${application['id']}',
          )
        else if (application['status'] == 'offer_expired')
          (
            kind: 'expired',
            title: 'Offer expired',
            amount: application['amount'],
            date: '${application['submitted_at'] ?? ''}',
            route: '/applications/${application['id']}',
          ),
    ]..sort((a, b) => b.date.compareTo(a.date));
    return items;
  }

  Widget _summary(AppState state) {
    final repaid = state.loans.where((l) => l['status'] == 'repaid').toList();
    double sum(Iterable<Map<String, dynamic>> loans, String key) => loans.fold(
      0,
      (total, loan) => total + (double.tryParse('${loan[key]}') ?? 0),
    );
    final borrowed = sum(
      state.loans.where((l) => l['status'] != 'payout_failed'),
      'principal',
    );
    Widget stat(String value, String label) => Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 20,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: const TextStyle(color: Color(0xFFB9C6D3), fontSize: 13),
          ),
        ],
      ),
    );
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0B2239), Color(0xFF123B52)],
        ),
      ),
      child: Row(
        children: [
          stat(shillings(borrowed.round()), 'Borrowed in total'),
          stat('${repaid.length}', 'Loans repaid'),
        ],
      ),
    );
  }

  Widget _tabs() => Container(
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(
      color: context.lw.surfaceRaised,
      borderRadius: BorderRadius.circular(30),
    ),
    child: Row(
      children: [
        for (final (index, label) in const ['Current', 'History'].indexed)
          Expanded(
            child: GestureDetector(
              key: ValueKey('loans-tab-$index'),
              onTap: () => setState(() => _tab = index),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(vertical: 11),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: _tab == index
                      ? context.lw.surface
                      : Colors.transparent,
                  borderRadius: BorderRadius.circular(26),
                  boxShadow: _tab == index ? softShadow(context) : null,
                ),
                child: Text(
                  label,
                  style: TextStyle(
                    color: _tab == index
                        ? context.lw.text
                        : context.lw.textMuted,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );

  Widget _current(Map<String, dynamic> loan) {
    final (label, tone) = loanStatus(loan);
    final total = double.tryParse('${loan['total_repayable']}') ?? 0;
    final paid = double.tryParse('${loan['paid']}') ?? 0;
    final active = loan['status'] == 'active';
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: LwCard(
        key: ValueKey('loan-${loan['id']}'),
        onTap: () => context.push('/loans/${loan['id']}'),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Loan of ${shillings(loan['principal'])}',
                    style: TextStyle(color: context.lw.textMuted, fontSize: 14),
                  ),
                ),
                StatusChip(label, tone: tone),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              shillings(loan['balance']),
              style: TextStyle(
                color: context.lw.text,
                fontSize: 28,
                fontWeight: FontWeight.w800,
              ),
            ),
            Text(
              'left to repay',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
            const SizedBox(height: 14),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: total == 0 ? 0 : (paid / total).clamp(0, 1),
                minHeight: 8,
                backgroundColor: context.lw.surfaceRaised,
                color: context.lw.brandMint,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${shillings(loan['paid'])} paid',
                    style: TextStyle(color: context.lw.textMuted, fontSize: 13),
                  ),
                ),
                if (loan['next_due_date'] != null)
                  Text(
                    'Next ${shortDate(loan['next_due_date'])}',
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
              ],
            ),
            if (active) ...[
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: const StadiumBorder(),
                      ),
                      onPressed: () => context.push('/loans/${loan['id']}'),
                      child: Text(
                        'Details',
                        style: TextStyle(color: context.lw.text),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: context.lwPrimary,
                        foregroundColor: context.lwOnPrimary,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      onPressed: () =>
                          context.push('/loans/${loan['id']}/repay'),
                      child: const Text('Repay'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _historyRow(_HistoryItem item) {
    final (icon, color) = switch (item.kind) {
      'repaid' => (LucideIcons400.circleCheck, context.lw.brandGreenText),
      'failed' => (LucideIcons400.circleAlert, context.lw.danger),
      'declined' => (LucideIcons400.circleX, context.lw.danger),
      _ => (LucideIcons400.timerOff, context.lw.textMuted),
    };
    return InkWell(
      onTap: () => context.push(item.route),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            CircleAvatar(
              radius: 21,
              backgroundColor: color.withValues(
                alpha: context.isDark ? 0.18 : 0.10,
              ),
              child: Icon(icon, color: color, size: 20),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.title,
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (item.date.length >= 10)
                    Text(
                      shortDate(item.date),
                      style: TextStyle(
                        color: context.lw.textMuted,
                        fontSize: 13,
                      ),
                    ),
                ],
              ),
            ),
            Text(
              shillings(item.amount),
              style: TextStyle(
                color: context.lw.text,
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(width: 4),
            Icon(
              LucideIcons400.chevronRight,
              color: context.lw.textMuted,
              size: 18,
            ),
          ],
        ),
      ),
    );
  }

  Widget _empty(String title, String body, {Widget? action}) => Padding(
    padding: const EdgeInsets.only(top: 30),
    child: Column(
      children: [
        CircleAvatar(
          radius: 34,
          backgroundColor: context.lw.surfaceRaised,
          child: Icon(
            LucideIcons400.wallet,
            color: context.lw.textMuted,
            size: 30,
          ),
        ),
        const SizedBox(height: 14),
        Text(
          title,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 18,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          body,
          textAlign: TextAlign.center,
          style: TextStyle(color: context.lw.textMuted, fontSize: 15),
        ),
        if (action != null) ...[const SizedBox(height: 18), action],
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final state = widget.appState;
      final current = state.loans
          .where(
            (l) => l['status'] == 'active' || l['status'] == 'awaiting_payout',
          )
          .toList();
      final history = _history(state);
      final filtered = _filter == 'all'
          ? history
          : history.where((item) => item.kind == _filter).toList();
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
          Appear(child: _summary(state)),
          const SizedBox(height: 18),
          _tabs(),
          const SizedBox(height: 18),
          if (_tab == 0) ...[
            if (current.isEmpty)
              _empty(
                'No loan right now',
                'When you borrow, your loan shows here until it is repaid.',
                action: PrimaryButton(
                  label: 'Borrow',
                  onPressed: () => startBorrowing(context, state),
                ),
              )
            else
              for (final (index, loan) in current.indexed)
                Appear(delay: 60 * index, child: _current(loan)),
          ] else ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (key, label) in const [
                  ('all', 'All'),
                  ('repaid', 'Repaid'),
                  ('declined', 'Not approved'),
                  ('failed', 'Failed'),
                  ('expired', 'Expired'),
                ])
                  ChoiceChip(
                    key: ValueKey('history-$key'),
                    label: Text(label),
                    selected: _filter == key,
                    onSelected: (_) => setState(() => _filter = key),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            if (filtered.isEmpty)
              _empty(
                'Nothing here yet',
                'Repaid loans and past applications show here.',
              )
            else
              LwCard(
                padding: EdgeInsets.zero,
                child: Column(
                  children: [
                    for (final (index, item) in filtered.indexed) ...[
                      if (index > 0)
                        Divider(
                          height: 1,
                          indent: 72,
                          color: context.lw.surfaceRaised,
                        ),
                      _historyRow(item),
                    ],
                  ],
                ),
              ),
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
