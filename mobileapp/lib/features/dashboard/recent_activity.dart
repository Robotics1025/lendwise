import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import 'applications_screen.dart';
import 'loan_widgets.dart';

/// One line in the Home "Recent activity" list.
/// Which way the money moves, which sets the icon and the amount's sign.
enum Flow { incoming, outgoing, none }

class Activity {
  final Flow flow;
  final String title;
  final String status;
  final Tone tone;
  final Object? amount;
  final String at;
  final String route;
  const Activity({
    required this.flow,
    required this.title,
    required this.status,
    required this.tone,
    required this.amount,
    required this.at,
    required this.route,
  });
}

(String, Tone) _paymentStatus(Object? status) => switch (status) {
  'succeeded' => ('Done', Tone.positive),
  'failed' => ('Failed', Tone.danger),
  _ => ('Pending', Tone.neutral),
};

/// Applications, payouts and repayments, newest first.
List<Activity> recentActivity(AppState state, {int limit = 5}) {
  final items = <Activity>[
    for (final application in state.applications)
      () {
        final (label, tone) = applicationStatus(application['status']);
        return Activity(
          flow: Flow.none,
          title: 'Loan application',
          status: label,
          tone: tone,
          amount: application['amount'],
          at: '${application['submitted_at'] ?? ''}',
          route: '/applications/${application['id']}',
        );
      }(),
    for (final loan in state.loans)
      for (final payment
          in ((loan['payments'] as List?) ?? const [])
              .cast<Map<String, dynamic>>())
        () {
          final payout = payment['kind'] == 'payout';
          final (label, tone) = _paymentStatus(payment['status']);
          final done = payment['status'] == 'succeeded';
          return Activity(
            flow: payout ? Flow.incoming : Flow.outgoing,
            title: payout ? 'Loan received' : 'Repayment',
            status: label,
            tone: tone,
            amount: payment['amount'],
            at: '${payment['created_at'] ?? ''}',
            route: !payout && done
                ? '/loans/${loan['id']}/receipt/${payment['id']}'
                : '/loans/${loan['id']}',
          );
        }(),
  ]..sort((a, b) => b.at.compareTo(a.at));
  return items.take(limit).toList();
}

/// The Home list of what happened lately, replacing the welcome cards once verified.
class RecentActivityCard extends StatelessWidget {
  final AppState appState;
  const RecentActivityCard({super.key, required this.appState});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) {
      final items = recentActivity(appState);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Recent activity',
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (items.isNotEmpty)
                TextButton(
                  onPressed: () => context.push('/transactions'),
                  child: const Text('See all'),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: context.isDark
                  ? context.lw.surfaceRaised
                  : context.lw.surface,
              borderRadius: BorderRadius.circular(18),
              boxShadow: softShadow(context),
            ),
            child: items.isEmpty
                ? Padding(
                    padding: const EdgeInsets.all(22),
                    child: Row(
                      children: [
                        CircleAvatar(
                          radius: 21,
                          backgroundColor: context.lw.surfaceRaised,
                          child: Icon(
                            LucideIcons400.history,
                            size: 20,
                            color: context.lw.textMuted,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Text(
                            'Your applications, payouts and repayments will show here.',
                            style: TextStyle(
                              color: context.lw.textMuted,
                              fontSize: 15,
                              height: 1.4,
                            ),
                          ),
                        ),
                      ],
                    ),
                  )
                : Column(
                    children: [
                      for (final (index, item) in items.indexed) ...[
                        if (index > 0)
                          Divider(
                            height: 1,
                            indent: 72,
                            color: context.lw.surfaceRaised,
                          ),
                        Appear(
                          delay: 60 * index,
                          child: _ActivityRow(item: item),
                        ),
                      ],
                    ],
                  ),
          ),
        ],
      );
    },
  );
}

class _ActivityRow extends StatelessWidget {
  final Activity item;
  const _ActivityRow({required this.item});

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final icon = switch (item.flow) {
      Flow.incoming => LucideIcons400.arrowDownLeft,
      Flow.outgoing => LucideIcons400.arrowUpRight,
      Flow.none => LucideIcons400.fileText,
    };
    final sign = switch (item.flow) {
      Flow.incoming => '+',
      Flow.outgoing => '\u2212',
      Flow.none => '',
    };
    final failed = item.tone == Tone.danger;
    // Money in is green with +, money out is red with a minus, like a bank statement.
    final flowColor = switch (item.flow) {
      Flow.incoming => lw.brandGreenText,
      Flow.outgoing => lw.danger,
      Flow.none => lw.text,
    };
    final amountColor = failed ? lw.textMuted : flowColor;
    return InkWell(
      onTap: () => context.push(item.route),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(
          children: [
            CircleAvatar(
              radius: 21,
              backgroundColor: item.flow == Flow.none
                  ? lw.surfaceRaised
                  : flowColor.withValues(alpha: context.isDark ? 0.18 : 0.10),
              child: Icon(icon, size: 20, color: flowColor),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.title,
                    style: TextStyle(
                      color: lw.text,
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text.rich(
                    TextSpan(
                      children: [
                        if (item.at.length >= 10)
                          TextSpan(text: '${shortDate(item.at)} · '),
                        TextSpan(
                          text: item.status,
                          style: TextStyle(
                            color: failed ? lw.danger : lw.textMuted,
                            fontWeight: failed
                                ? FontWeight.w600
                                : FontWeight.w400,
                          ),
                        ),
                      ],
                    ),
                    style: TextStyle(color: lw.textMuted, fontSize: 14),
                  ),
                ],
              ),
            ),
            Text(
              '$sign${shillings(item.amount)}',
              style: TextStyle(
                color: amountColor,
                fontSize: 16,
                fontWeight: FontWeight.w700,
                decoration: failed ? TextDecoration.lineThrough : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
