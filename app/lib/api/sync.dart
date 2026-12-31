import 'dart:async';

import 'package:flutter/painting.dart';

import 'package:intl/intl.dart';

import '../data/mobile_money.dart';
import '../flow/session.dart';
import '../screens/borrow/borrow_status_screens.dart';
import '../screens/borrow/offer_screens.dart';
import '../screens/home/home_model.dart';
import '../screens/loans/loans_screens.dart';
import '../screens/notifications/notifications_screen.dart';
import 'backend.dart';

/// 300000 as "300,000".
String ugxPlain(int v) => NumberFormat('#,##0', 'en_US').format(v);

int _money(Object? v) => double.tryParse('${v ?? 0}')?.round() ?? 0;
DateTime? _date(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

String _label(String phone) {
  final name = switch (networkOf(phone)) {
    MobileNetwork.mtn => 'MTN',
    MobileNetwork.airtel => 'Airtel',
    null => 'mobile money',
  };
  return '$name ${displayMsisdn(phone)}';
}

Future<Object?> _tryGet(Future<dynamic> future) async {
  try {
    return await future;
  } catch (_) {
    return null;
  }
}

/// Whether a `payout_failed` loan has been superseded by a newer loan or application.
bool isSupersededFailedLoan(
  Map<String, dynamic> loan,
  List<Map<String, dynamic>> loans,
  List<Map<String, dynamic>> apps,
) {
  if (loan['status'] != 'payout_failed') return false;
  final index = loans.indexOf(loan);
  if (index > 0) return true;
  final loanId = loan['id'];
  final failedAt = _date(loan['accepted_at']) ?? _date(loan['opened_at']);
  for (final a in apps) {
    if (a['id'] == loanId) continue;
    final status = a['status'];
    if (status == 'submitted' || status == 'in_review' || status == 'approved') {
      return true;
    }
    if (failedAt != null) {
      final submittedAt = _date(a['submitted_at']);
      if (submittedAt != null && !submittedAt.isBefore(failedAt)) {
        return true;
      }
    }
  }
  return false;
}

/// Picks the Home state from live account identity, loans, and applications.
HomeView resolveHomeState({
  required String identity,
  required List<Map<String, dynamic>> loans,
  required List<Map<String, dynamic>> apps,
}) {
  if (identity == 'not_started' || identity == 'in_progress' || identity == 'rejected') {
    return HomeStates.verifyId;
  }
  if (identity == 'pending') {
    return HomeStates.idChecking;
  }
  final running = loans
      .where((l) => l['status'] == 'awaiting_payout' || l['status'] == 'active')
      .firstOrNull;
  if (running != null) {
    if (running['status'] == 'awaiting_payout') return HomeStates.moneyOnWay;
    return ((running['days_overdue'] as num?) ?? 0) > 0
        ? HomeStates.paymentLate
        : HomeStates.loanActive;
  }
  final offered = apps.where((a) => a['status'] == 'approved').firstOrNull;
  if (offered != null) return HomeStates.offerReady;
  final open = apps
      .where((a) => a['status'] == 'submitted' || a['status'] == 'in_review')
      .firstOrNull;
  if (open != null) return HomeStates.requestChecking;
  final latestFailed = loans
      .where((l) => l['status'] == 'payout_failed' && !isSupersededFailedLoan(l, loans, apps))
      .firstOrNull;
  if (latestFailed != null) return HomeStates.notSent;
  return HomeStates.ready;
}

/// Fills [session] from the API: who the borrower is, their ID check,
/// applications, offer and loans, and the Home state that follows.
Future<void> syncSession(Session session, Backend backend) async {
  final results = await Future.wait<Object?>([
    backend.refreshMe(),
    backend.api.request('GET', '/v1/me/loan-applications'),
    backend.api.request('GET', '/v1/me/loans'),
    _tryGet(backend.api.request('GET', '/v1/me/identity')),
    _tryGet(backend.api.request('GET', '/v1/me/borrowing-limit')),
    _tryGet(backend.api.request('GET', '/v1/me/referrals')),
    _tryGet(backend.api.request('GET', '/v1/me/notifications?limit=50')),
  ]);

  final me = results[0]! as Map<String, dynamic>;
  final apps = ((results[1]! as Map<String, dynamic>)['items'] as List)
      .cast<Map<String, dynamic>>();
  final loans = (results[2]! as List).cast<Map<String, dynamic>>();
  final identityData = results[3] as Map<String, dynamic>?;
  final lim = results[4] as Map<String, dynamic>?;
  final refs = results[5] as Map<String, dynamic>?;
  final noticesPage = results[6] as Map<String, dynamic>?;

  final phone = (me['phone_number'] ?? me['mobile_money_number'] ?? '') as String;
  final identity = me['identity_status'] as String? ?? 'not_started';

  session.phone = phone.startsWith('+') ? phone : (phone.isEmpty ? '' : '+$phone');
  session.referralCode = '';
  final inviteCode = refs?['invite_code'] as String?;
  if (inviteCode != null && inviteCode.isNotEmpty) {
    session.referralCode = inviteCode;
  }
  session.fullName = (me['display_name'] as String?) ?? session.fullName;
  session.idConfirmed = identity == 'verified';
  session.identityStatus = identity;
  session.email = (me['email'] as String?) ?? '';
  if (identity == 'pending') {
    // A no-op for most borrowers; lets an allowlisted test number be re-checked.
    try {
      final view = await backend.api.request('POST', '/v1/me/identity/submission', idempotent: true)
          as Map<String, dynamic>;
      if (view['status'] == 'verified') {
        await syncSession(session, backend);
        return;
      }
    } catch (_) {}
  }
  if (identity != 'not_started' && identityData != null) {
    session.nin = (identityData['nin_masked'] as String?) ?? '';
    session.identitySubmittedAt = _date(identityData['submitted_at']);
    session.identityDecidedAt = _date(identityData['decided_at']);
    session.identityRejection = identityData['rejection_reason'] as String?;
    final dob = DateTime.tryParse('${identityData['date_of_birth']}');
    session.dateOfBirth = dob == null ? '' : DateFormat('d MMMM y').format(dob);
  }
  final avatarVersion = me['avatar_version'];
  session.avatar = avatarVersion == null
      ? null
      : NetworkImage(
          '${backend.api.uri('/v1/me/avatar')}?v=$avatarVersion',
          headers: {'Authorization': 'Bearer ${backend.api.token}'},
        );

  session.applications = [
    for (final a in apps)
      ApplicationRow(
        _money(a['amount']),
        _date(a['submitted_at']) ?? DateTime.now(),
        switch (a['status']) {
          'approved' => ApplicationStatus.offerReady,
          'offer_accepted' => ApplicationStatus.received,
          'rejected' => ApplicationStatus.notApproved,
          'offer_expired' || 'offer_declined' => ApplicationStatus.expired,
          _ => ApplicationStatus.checking,
        },
        reference: a['id'] as String?,
        decided: _date((a['decision'] as Map?)?['decided_at']),
      ),
  ];

  session.loans = [
    for (final l in loans)
      Loan(
        reference: l['id'] as String,
        amount: _money(l['principal']),
        interest: _money(l['total_interest']) + _money(l['fees']),
        repaid: _money(l['paid']),
        dueDate: _date(l['next_due_date']) ??
            _date(((l['instalments'] as List?)?.lastOrNull as Map?)?['due_date']) ??
            DateTime.now(),
        startDate: _date(l['activated_at']) ?? _date(l['accepted_at']) ?? DateTime.now(),
        payoutLabel: _label('${l['pay_to'] ?? phone}'),
        // A loan's id is its application's id; the purpose comes from the application.
        purpose: (((apps.where((a) => a['id'] == l['id']).firstOrNull?['applicant'] as Map?)?['purpose']) ?? '') as String,
        stage: switch (l['status']) {
          'awaiting_payout' => LoanStage.sending,
          'payout_failed' => LoanStage.notSent,
          'repaid' => LoanStage.closed,
          _ => LoanStage.active,
        },
        archived: isSupersededFailedLoan(l, loans, apps),
        overdue: ((l['days_overdue'] as num?) ?? 0) > 0,
        nextDueAmount: l['next_due_amount'] == null
            ? null
            : _money(l['next_due_amount']) + _money(l['amount_overdue']),
        payments: [
          for (final p in (l['payments'] as List).cast<Map<String, dynamic>>())
            if (p['status'] == 'succeeded')
              LoanMove(
                incoming: p['kind'] == 'payout',
                amount: _money(p['amount']),
                date: _date(p['updated_at']) ?? DateTime.now(),
                detail: p['kind'] == 'payout'
                    ? _label('${l['pay_to'] ?? phone}')
                    : _label('${p['pay_from'] ?? phone}'),
              ),
        ],
      ),
  ];

  final open = apps.where((a) => a['status'] == 'submitted' || a['status'] == 'in_review').firstOrNull;
  final offered = apps.where((a) => a['status'] == 'approved').firstOrNull;
  final latest = apps.firstOrNull;
  session.requestRef = (offered ?? open ?? latest)?['id'] as String?;

  final offer = offered?['offer'] as Map<String, dynamic>?;
  if (offer != null) {
    final q = offer['quote'] as Map<String, dynamic>;
    var lateFee = 0.0;
    try {
      final terms = await backend.api.request('GET', '/v1/me/loan-terms') as Map<String, dynamic>;
      lateFee = double.tryParse('${terms['late_fee_percent'] ?? 0}') ?? 0;
    } catch (_) {}
    session.offer = LoanOffer(
      amount: _money(q['principal']),
      interest: _money(q['total_repayable']) - _money(q['principal']),
      dueDate: _date(q['first_due_date']) ?? DateTime.now(),
      payoutLabel: _label(session.phone),
      network: _label(session.phone).split(' ').first,
      expiresAt: _date(offer['expires_at']) ?? DateTime.now(),
      lateFeePercent: lateFee,
    );
  } else {
    session.offer = null;
  }

  // Borrowing limit and level (the API owns the level policy).
  // Fetch for every signed-in borrower so live policy tiers are visible even before ID verification,
  // while keeping borrowing disabled (limit == 0) until verified.
  if (lim != null) {
    final rawLevels = (lim['levels'] as List? ?? const []);
    final levels = [
      for (final l in rawLevels)
        if (l is Map) l.cast<String, dynamic>(),
    ];
    if (levels.isNotEmpty) {
      levels.sort((a, b) => ((a['level'] as num?) ?? 0).compareTo((b['level'] as num?) ?? 0));
      session.levelLimits = [for (final l in levels) _money(l['limit'])];
    } else {
      session.levelLimits = const [];
    }
    session.level = (lim['level'] as num?)?.toInt() ?? 1;
    session.limit = identity == 'verified' ? _money(lim['limit']) : 0;
    session.howToIncrease = lim['how_to_increase'] as String?;
  } else if (identity != 'verified') {
    session.level = 1;
    session.limit = 0;
  }

  // Track level-ups for verified live borrowers across syncs without triggering on first login.
  if (identity == 'verified' && lim != null && session.phone.isNotEmpty) {
    final seen = await backend.seenLevel(session.phone);
    if (seen == null) {
      await backend.saveSeenLevel(session.phone, session.level);
    } else if (session.level > seen) {
      session.pendingLevelUp = LevelUpEvent(
        levelBefore: seen,
        levelAfter: session.level,
        limitAfter: session.limit,
        totalLevels: session.levelLimits.isEmpty ? session.level : session.levelLimits.length,
      );
    } else if (session.level < seen) {
      await backend.saveSeenLevel(session.phone, session.level);
    }
  }

  // Recent activity, newest first, from what really happened.
  final events = <(DateTime, ActivityItem)>[];
  final day = DateFormat('d MMM');
  if (identity == 'verified' && session.identityDecidedAt != null) {
    events.add((session.identityDecidedAt!, ActivityItem(ActivityKind.id, 'ID confirmed', day.format(session.identityDecidedAt!))));
  }
  for (final a in apps) {
    final at = _date(a['submitted_at']);
    if (at == null) continue;
    events.add((at, ActivityItem(ActivityKind.request, 'Loan request sent', day.format(at), amount: 'UGX ${ugxPlain(_money(a['amount']))}')));
  }
  for (final l in loans) {
    for (final p in (l['payments'] as List).cast<Map<String, dynamic>>()) {
      if (p['status'] != 'succeeded') continue;
      final at = _date(p['updated_at']) ?? DateTime.now();
      final payout = p['kind'] == 'payout';
      events.add((
        at,
        ActivityItem(
          payout ? ActivityKind.received : ActivityKind.paid,
          payout ? 'Money received' : 'Payment made',
          '${day.format(at)} · ${_label('${payout ? l['pay_to'] : (p['pay_from'] ?? l['pay_to'])}').split(' ').first}',
          amount: '${payout ? '+' : '−'} UGX ${ugxPlain(_money(p['amount']))}',
        ),
      ));
    }
    final closed = _date(l['closed_at']);
    if (l['status'] == 'repaid' && closed != null) {
      events.add((closed, ActivityItem(ActivityKind.repaid, 'Loan repaid', day.format(closed), amount: 'UGX ${ugxPlain(_money(l['total_repayable']))}')));
    }
  }
  events.sort((a, b) => b.$1.compareTo(a.$1));
  session.activity = [for (final e in events.take(5)) e.$2];
  session.live = true;

  final home = resolveHomeState(identity: identity, loans: loans, apps: apps);
  if (noticesPage != null) {
    _applyNotices(session, noticesPage);
  }
  session.update(home: home);
  unawaited(backend.registerDevice());
}

void _applyNotices(Session session, Map<String, dynamic> page) {
  final items = (page['items'] as List? ?? const []).cast<Map<String, dynamic>>();
  session.notices = [
    for (final n in items)
      Notice(
        id: n['id'] as String?,
        kind: _noticeKind(n['kind'] as String? ?? ''),
        title: n['title'] as String? ?? '',
        body: n['body'] as String? ?? '',
        at: (DateTime.tryParse(n['created_at'] as String? ?? '') ?? DateTime.now()).toLocal(),
        unread: n['read_at'] == null,
        route: _noticeRoute(n['kind'] as String? ?? ''),
      ),
  ];
}

/// Replaces the in-app notification list with the borrower's notifications from the API.
Future<void> syncNotices(Session session, Backend backend) async {
  try {
    final page = await backend.api.request('GET', '/v1/me/notifications?limit=50') as Map<String, dynamic>;
    _applyNotices(session, page);
    session.noticesChanged();
  } catch (_) {
    // Keep what is shown; the next sync tries again.
  }
}

NoticeKind _noticeKind(String kind) => switch (kind) {
      'identity_submitted' || 'identity_verified' || 'identity_rejected' || 'finish_signup' => NoticeKind.identity,
      'application_received' || 'application_rejected' => NoticeKind.received,
      'loan_approved' || 'offer_expiring' => NoticeKind.offer,
      'money_sent' || 'payout_failed' || 'repayment_received' || 'loan_repaid' => NoticeKind.moneySent,
      'repayment_due_3d' || 'repayment_due_today' || 'repayment_overdue' => NoticeKind.reminder,
      'limit_increased' => NoticeKind.limitUp,
      'referral_joined' => NoticeKind.friend,
      'support_reply' => NoticeKind.support,
      _ => NoticeKind.received,
    };

String? _noticeRoute(String kind) => switch (kind) {
      'identity_submitted' || 'identity_verified' || 'identity_rejected' || 'finish_signup' => '/verify/status',
      'application_received' || 'application_rejected' => '/applications',
      'loan_approved' || 'offer_expiring' => '/offer',
      'money_sent' || 'payout_failed' || 'repayment_received' || 'loan_repaid' => '/loans',
      'repayment_due_3d' || 'repayment_due_today' || 'repayment_overdue' => '/loans',
      'limit_increased' => '/account/level',
      'referral_joined' => '/account/invite',
      'support_reply' => '/help/chat',
      _ => null,
    };
