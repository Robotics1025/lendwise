import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

const _months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', //
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/// "2026-12-01" as "01 Dec 2026".
String shortDate(Object? iso) {
  final value = DateTime.tryParse('$iso');
  if (value == null) return '';
  return '${value.day.toString().padLeft(2, '0')} ${_months[value.month - 1]} ${value.year}';
}

int _whole(Object? amount) => int.tryParse('$amount'.split('.').first) ?? 0;

/// What the borrower sees about a loan's state, in plain words.
String loanHeadline(Map<String, dynamic> loan) => switch (loan['status']) {
  'awaiting_payout' =>
    loan['payout_status'] == 'held'
        ? 'Approved. We will send your money soon.'
        : 'Sending your money to Mobile Money…',
  'payout_failed' => 'We could not send your money. Our team will contact you.',
  'repaid' => 'Fully repaid. Thank you!',
  _ =>
    (loan['days_overdue'] as int? ?? 0) > 0
        ? '${loan['days_overdue']} days overdue'
        : 'Next payment ${shortDate(loan['next_due_date'])}',
};

class ActiveLoanCard extends StatelessWidget {
  final AppState appState;
  final Map<String, dynamic> loan;
  const ActiveLoanCard({super.key, required this.appState, required this.loan});

  @override
  Widget build(BuildContext context) {
    final active = loan['status'] == 'active';
    final overdue = (loan['days_overdue'] as int? ?? 0) > 0;
    final total = _whole(loan['total_repayable']);
    final paid = _whole(loan['paid']);
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: context.isDark ? context.lw.surfaceRaised : context.lw.surface,
        borderRadius: BorderRadius.circular(22),
        boxShadow: softShadow(context),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            active ? 'Amount to repay' : 'Your loan',
            style: TextStyle(color: context.lw.textMuted, fontSize: 15),
          ),
          const SizedBox(height: 6),
          Text(
            shillings(active ? loan['balance'] : loan['amount_received']),
            style: TextStyle(
              color: context.lw.text,
              fontSize: 32,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            loanHeadline(loan),
            style: TextStyle(
              color: overdue ? context.lw.danger : context.lw.brandGreenText,
              fontSize: 15,
              fontWeight: FontWeight.w600,
            ),
          ),
          if (active) ...[
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: LinearProgressIndicator(
                value: total == 0 ? 0 : paid / total,
                minHeight: 8,
                color: context.lwPrimary,
                backgroundColor: context.lw.surfaceRaised,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              '${shillings(paid)} paid of ${shillings(total)}',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
            if (loan['next_due_amount'] != null) ...[
              const SizedBox(height: 4),
              Text(
                'Due by ${shortDate(loan['next_due_date'])}: ${shillings(loan['next_due_amount'])}',
                style: TextStyle(color: context.lw.text, fontSize: 15),
              ),
            ],
            const SizedBox(height: 18),
            PrimaryButton(
              label: 'Repay',
              onPressed: () => showRepaySheet(context, appState, loan),
            ),
          ],
          TextButton(
            onPressed: () => context.push('/loans/${loan['id']}'),
            child: Text(
              'View details',
              style: TextStyle(color: context.lw.brandGreenText, fontSize: 16),
            ),
          ),
        ],
      ),
    );
  }
}

/// Opens the repay flow: how much, how to pay, confirm.
/// With [replace], the flow takes the current page's place.
Future<void> showRepaySheet(
  BuildContext context,
  AppState appState,
  Map<String, dynamic> loan, {
  bool replace = false,
}) async {
  final path = '/loans/${loan['id']}/repay';
  if (replace) {
    GoRouter.of(context).pushReplacement(path);
  } else {
    GoRouter.of(context).push(path);
  }
}

/// The newest repayment on [loan], if any.
Map<String, dynamic>? newestRepayment(Map<String, dynamic> loan) {
  Map<String, dynamic>? newest;
  for (final payment
      in (loan['payments'] as List? ?? const []).cast<Map<String, dynamic>>()) {
    if (payment['kind'] != 'repayment') continue;
    if (newest == null ||
        '${payment['created_at']}'.compareTo('${newest['created_at']}') > 0) {
      newest = payment;
    }
  }
  return newest;
}

class LoanDetailsScreen extends StatefulWidget {
  final AppState appState;
  final String loanId;
  const LoanDetailsScreen({
    super.key,
    required this.appState,
    required this.loanId,
  });

  @override
  State<LoanDetailsScreen> createState() => _LoanDetailsScreenState();
}

class _LoanDetailsScreenState extends State<LoanDetailsScreen> {
  String? _error;

  AppState get appState => widget.appState;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      await appState.loadLoan(widget.loanId);
      if (mounted) setState(() => _error = null);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) {
      final loan = appState.loans.firstWhere(
        (l) => l['id'] == widget.loanId,
        orElse: () => const {},
      );
      final instalments = (loan['instalments'] as List? ?? const [])
          .cast<Map<String, dynamic>>();
      final payments =
          (loan['payments'] as List? ?? const [])
              .cast<Map<String, dynamic>>()
              .toList()
            ..sort(
              (a, b) => '${b['created_at']}'.compareTo('${a['created_at']}'),
            );
      final overdue = (loan['days_overdue'] as int? ?? 0) > 0;
      return DetailPage(
        title: 'Loan details',
        onRefresh: _load,
        bottom: loan['status'] == 'active'
            ? PrimaryButton(
                label: 'Repay',
                onPressed: () => showRepaySheet(context, appState, loan),
              )
            : null,
        children: loan.isEmpty
            ? [if (_error != null) ErrorLine(_error) else const LoadingView()]
            : [
                if (overdue && loan['status'] == 'active') ...[
                  NoticeBanner(
                    key: const ValueKey('overdue-banner'),
                    icon: LucideIcons400.circleAlert,
                    tone: Tone.danger,
                    message:
                        '${shillings(loan['amount_overdue'])} is ${loan['days_overdue']} days overdue. Tap to see your options.',
                    onTap: () => context.push('/loans/${loan['id']}/overdue'),
                  ),
                  const SizedBox(height: 14),
                ],
                if (loan['status'] == 'payout_failed') ...[
                  NoticeBanner(
                    icon: LucideIcons400.circleAlert,
                    tone: Tone.danger,
                    message: 'We could not send your money. Nothing is owed until it reaches you.',
                    onTap: () =>
                        context.push('/loans/${loan['id']}/payout-help'),
                  ),
                  const SizedBox(height: 14),
                ],
                Text(
                  loanHeadline(loan),
                  style: TextStyle(
                    color: overdue
                        ? context.lw.danger
                        : context.lw.brandGreenText,
                    fontSize: 17,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: context.lw.surfaceRaised,
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    children: [
                      InfoRow('You borrowed', shillings(loan['principal'])),
                      InfoRow(
                        'Sent to you',
                        shillings(loan['amount_received']),
                      ),
                      InfoRow('Fees', shillings(loan['fees'])),
                      InfoRow('Interest', shillings(loan['total_interest'])),
                      InfoRow(
                        'Total to repay',
                        shillings(loan['total_repayable']),
                      ),
                      InfoRow('Paid so far', shillings(loan['paid'])),
                      InfoRow(
                        'Left to pay',
                        shillings(loan['balance']),
                        strong: true,
                      ),
                      InfoRow('Mobile Money number', '${loan['pay_to']}'),
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                const SectionHeading('Payment plan'),
                for (final i in instalments)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      i['status'] == 'paid'
                          ? LucideIcons400.circleCheck
                          : i['status'] == 'overdue'
                          ? LucideIcons400.circleAlert
                          : LucideIcons400.circle,
                      color: i['status'] == 'overdue'
                          ? context.lw.danger
                          : context.lw.brandGreenText,
                    ),
                    title: Text(
                      shillings(i['amount']),
                      style: TextStyle(color: context.lw.text),
                    ),
                    subtitle: Text(
                      'Due ${shortDate(i['due_date'])}',
                      style: TextStyle(color: context.lw.textMuted),
                    ),
                    trailing: StatusChip(
                      switch (i['status']) {
                        'paid' => 'Paid',
                        'overdue' => 'Overdue',
                        _ => 'Due',
                      },
                      tone: switch (i['status']) {
                        'paid' => Tone.positive,
                        'overdue' => Tone.danger,
                        _ => Tone.neutral,
                      },
                    ),
                  ),
                if (payments.isNotEmpty) ...[
                  const SizedBox(height: 18),
                  const SectionHeading('Payments'),
                  for (final p in payments)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      onTap: p['status'] == 'succeeded'
                          ? () => context.push(
                              '/loans/${loan['id']}/receipt/${p['id']}',
                            )
                          : null,
                      title: Text(
                        '${p['kind'] == 'payout' ? 'Sent to you' : 'Repayment'} · ${shillings(p['amount'])}',
                        style: TextStyle(color: context.lw.text),
                      ),
                      subtitle: Text(
                        shortDate(p['created_at']),
                        style: TextStyle(color: context.lw.textMuted),
                      ),
                      trailing: StatusChip(
                        paymentLabel(p['status']),
                        tone: paymentTone(p['status']),
                      ),
                    ),
                ],
              ],
      );
    },
  );
}

String paymentLabel(Object? status) => switch (status) {
  'succeeded' => 'Done',
  'failed' => 'Failed',
  'held' => 'On hold',
  _ => 'Waiting',
};

Tone paymentTone(Object? status) => switch (status) {
  'succeeded' => Tone.positive,
  'failed' => Tone.danger,
  _ => Tone.neutral,
};

/// The loan at a glance in a sheet over the current page, with Repay and a link to
/// the full details.
Future<void> showLoanSheet(
  BuildContext context,
  AppState appState,
  Map<String, dynamic> loan,
) {
  final router = GoRouter.of(context);
  return showBlurSheet<void>(
    context,
    builder: (sheet) => _LoanSheet(
      loan: loan,
      onRepay: () {
        Navigator.of(sheet).pop();
        router.push('/loans/${loan['id']}/repay');
      },
      onDetails: () {
        Navigator.of(sheet).pop();
        router.push('/loans/${loan['id']}');
      },
    ),
  );
}

class _LoanSheet extends StatelessWidget {
  final Map<String, dynamic> loan;
  final VoidCallback onRepay;
  final VoidCallback onDetails;
  const _LoanSheet({
    required this.loan,
    required this.onRepay,
    required this.onDetails,
  });

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final instalments = (loan['instalments'] as List? ?? const [])
        .cast<Map<String, dynamic>>();
    Widget row(String label, String value, {bool strong = false}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: TextStyle(color: lw.textMuted, fontSize: 15),
            ),
          ),
          Text(
            value,
            style: TextStyle(
              color: lw.text,
              fontSize: strong ? 17 : 15,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
            ),
          ),
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 10, 22, 18),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Your loan',
            style: TextStyle(color: lw.textMuted, fontSize: 15),
          ),
          const SizedBox(height: 4),
          Text(
            shillings(loan['balance']),
            style: TextStyle(
              color: lw.text,
              fontSize: 32,
              fontWeight: FontWeight.w800,
            ),
          ),
          Text(
            'left to repay',
            style: TextStyle(color: lw.textMuted, fontSize: 15),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: lw.surfaceRaised,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              children: [
                row('Received', shillings(loan['amount_received'])),
                row('Paid so far', shillings(loan['paid'])),
                if (loan['next_due_date'] != null)
                  row(
                    'Next payment',
                    '${shillings(loan['next_due_amount'])} · ${shortDate(loan['next_due_date'])}',
                  ),
                row(
                  'Total to repay',
                  shillings(loan['total_repayable']),
                  strong: true,
                ),
              ],
            ),
          ),
          if (instalments.length > 1) ...[
            const SizedBox(height: 12),
            Text(
              '${instalments.length} instalments',
              style: TextStyle(color: lw.textMuted, fontSize: 14),
            ),
          ],
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    shape: const StadiumBorder(),
                    side: BorderSide(
                      color: lw.textMuted.withValues(alpha: 0.4),
                    ),
                  ),
                  onPressed: onDetails,
                  child: Text(
                    'Full details',
                    style: TextStyle(color: lw.text, fontSize: 16),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: PrimaryButton(label: 'Repay', onPressed: onRepay),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
