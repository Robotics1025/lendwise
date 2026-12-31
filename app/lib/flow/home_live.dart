import 'package:intl/intl.dart';

import '../screens/home/home_model.dart';
import 'borrow_flow.dart';
import 'session.dart';

/// The Home template for the borrower's state, with their real figures: limit,
/// level, the request, offer or loan amounts, due dates and recent activity.
/// Test-data builds (no API) keep the Figma sample text.
HomeView liveHome(Session s) {
  final t = s.home;
  if (!s.live) return t;
  final day = DateFormat('d MMM');
  final totalLevels = s.levelLimits.length;
  final level = s.levelLimits.isEmpty
      ? (s.level < 1 ? 1 : s.level)
      : s.level.clamp(1, s.levelLimits.length);
  final limit = s.limit;
  final levelText = 'Level $level';
  final nextLimit = level < s.levelLimits.length ? s.levelLimits[level] : null;
  final levelNote = s.howToIncrease ??
      (s.levelLimits.isEmpty
          ? 'Borrow and repay on time to grow your limit.'
          : nextLimit == null
              ? 'You are at the highest level.'
              : 'Repay on time to reach Level ${level + 1} and borrow up to UGX ${ugx(nextLimit)}.');
  final loan = s.activeLoan;
  final request = s.applications.isEmpty ? null : s.applications.first;
  final offer = s.offer;
  final invite = const QuickAction('Share code', live: true);

  List<QuickAction> actions(String borrow, {bool borrowLive = false, String repay = 'No loan yet', bool repayLive = false}) => [
        QuickAction(borrow, live: borrowLive),
        QuickAction(repay, live: repayLive),
        QuickAction(levelText, live: true),
        invite,
      ];

  if (identical(t, HomeStates.verifyId) || identical(t, HomeStates.idChecking)) {
    return t.copyWith(activity: s.activity);
  }
  if (identical(t, HomeStates.ready)) {
    return t.copyWith(
      chip: levelText,
      heroTitle: 'UGX ${ugx(limit)}',
      actions: actions('Up to ${ugx(limit)}', borrowLive: true),
      activity: s.activity,
      level: level,
      levelLimit: 'UGX ${ugx(limit)}',
      levelNote: levelNote,
      totalLevels: totalLevels,
    );
  }
  if (identical(t, HomeStates.requestChecking)) {
    return t.copyWith(
      heroTitle: request == null ? t.heroTitle : 'UGX ${ugx(request.amount)}',
      actions: actions('Request open'),
      activity: s.activity,
      level: level,
      levelLimit: 'UGX ${ugx(limit)}',
      levelNote: levelNote,
      totalLevels: totalLevels,
    );
  }
  if (identical(t, HomeStates.offerReady)) {
    return t.copyWith(
      heroTitle: offer == null ? t.heroTitle : 'UGX ${ugx(offer.amount)}',
      heroBody: offer == null ? t.heroBody : 'Accept before ${DateFormat('d MMM, HH:mm').format(offer.expiresAt)}',
      actions: actions('Offer waiting'),
      activity: s.activity,
      level: level,
      levelLimit: 'UGX ${ugx(limit)}',
      levelNote: levelNote,
      totalLevels: totalLevels,
    );
  }
  if (loan != null &&
      (identical(t, HomeStates.moneyOnWay) ||
          identical(t, HomeStates.notSent) ||
          identical(t, HomeStates.loanActive) ||
          identical(t, HomeStates.paymentLate))) {
    final due = day.format(loan.dueDate);
    final late = DateTime.now().difference(loan.dueDate).inDays;
    final rawNetwork = loan.payoutLabel.split(' ').first.trim();
    final network = rawNetwork.isEmpty ? 'Mobile money' : rawNetwork;
    return t.copyWith(
      heroTitle: identical(t, HomeStates.moneyOnWay) || identical(t, HomeStates.notSent)
          ? 'UGX ${ugx(loan.amount)}'
          : 'UGX ${ugx(loan.left)}',
      heroBody: switch (t) {
        _ when identical(t, HomeStates.moneyOnWay) => 'To ${loan.payoutLabel} · we will tell you when it lands',
        _ when identical(t, HomeStates.notSent) =>
          '$network could not complete the transfer. Nothing is owed yet.',
        // Weekly loans: what is due this week, not only the total.
        _ when identical(t, HomeStates.loanActive) &&
                loan.nextDueAmount != null &&
                loan.nextDueAmount! < loan.left =>
          'This week: pay UGX ${ugx(loan.nextDueAmount!)} by $due',
        _ when identical(t, HomeStates.loanActive) => 'Repaid UGX ${ugx(loan.repaid)} of ${ugx(loan.total)}',
        _ when identical(t, HomeStates.paymentLate) => 'Due $due. Pay what you can to keep your level.',
        _ => t.heroBody,
      },
      chip: identical(t, HomeStates.loanActive)
          ? 'Due $due'
          : identical(t, HomeStates.paymentLate)
              ? '$late ${late == 1 ? 'day' : 'days'} late'
              : null,
      actions: actions(
        identical(t, HomeStates.moneyOnWay)
            ? 'Loan open'
            : identical(t, HomeStates.notSent)
                ? 'Request again'
                : 'After repaying',
        borrowLive: identical(t, HomeStates.notSent),
        repay: identical(t, HomeStates.paymentLate)
            ? '$late ${late == 1 ? 'day' : 'days'} late'
            : identical(t, HomeStates.loanActive)
                ? 'Due $due'
                : identical(t, HomeStates.notSent)
                    ? 'Nothing due'
                    : 'After payout',
        // Nothing to repay until the money has landed.
        repayLive: identical(t, HomeStates.loanActive) || identical(t, HomeStates.paymentLate),
      ),
      activity: s.activity,
      level: level,
      levelLimit: 'UGX ${ugx(limit)}',
      levelNote: identical(t, HomeStates.paymentLate)
          ? 'Pay now to keep Level $level. After 30 days late you go back to Level 1.'
          : identical(t, HomeStates.notSent)
              ? 'Your level stays the same while we sort out the payout.'
              : 'Repay by $due to keep moving up.',
      totalLevels: totalLevels,
    );
  }
  return t.copyWith(
    activity: s.activity,
    level: level,
    levelLimit: 'UGX ${ugx(limit)}',
    levelNote: levelNote,
    totalLevels: totalLevels,
  );
}
