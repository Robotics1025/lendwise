import '../providers/app_state.dart';

/// Which way money moves on one activity line.
enum MoneyFlow { incoming, outgoing, none }

/// One line in "Recent activity" and "Money in and out".
class Activity {
  final MoneyFlow flow;
  final String title;
  final String status;
  final Object? amount;
  final String at;
  final String route;
  const Activity({
    required this.flow,
    required this.title,
    required this.status,
    required this.amount,
    required this.at,
    required this.route,
  });
}

/// The words the app and the staff console share for an application's status.
String applicationStatusWord(Object? status) => switch (status) {
  'submitted' || 'in_review' => 'Being checked',
  'approved' => 'Offer ready',
  'offer_accepted' => 'Accepted',
  'rejected' => 'Not approved',
  'offer_expired' => 'Offer expired',
  'withdrawn' => 'Withdrawn',
  _ => '$status'.replaceAll('_', ' '),
};

String _paymentWord(Object? status) => switch (status) {
  'succeeded' => 'Done',
  'failed' => 'Failed',
  _ => 'Pending',
};

/// Applications, payouts and repayments, newest first.
List<Activity> recentActivity(AppState state, {int? limit}) {
  final items = <Activity>[
    for (final application in state.applications)
      Activity(
        flow: MoneyFlow.none,
        title: 'Loan request',
        status: applicationStatusWord(application['status']),
        amount: application['amount'],
        at: '${application['submitted_at'] ?? ''}',
        route: '/applications/${application['id']}',
      ),
    for (final loan in state.loans)
      for (final payment
          in ((loan['payments'] as List?) ?? const [])
              .cast<Map<String, dynamic>>())
        Activity(
          flow: payment['kind'] == 'payout'
              ? MoneyFlow.incoming
              : MoneyFlow.outgoing,
          title: payment['kind'] == 'payout' ? 'Loan received' : 'You paid',
          status: _paymentWord(payment['status']),
          amount: payment['amount'],
          at: '${payment['created_at'] ?? ''}',
          route: '/loans/${loan['id']}',
        ),
  ]..sort((a, b) => b.at.compareTo(a.at));
  return limit == null ? items : items.take(limit).toList();
}
