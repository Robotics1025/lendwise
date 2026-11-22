import 'package:flutter/painting.dart';

import 'package:intl/intl.dart';

import '../data/mobile_money.dart';
import '../flow/session.dart';
import '../screens/borrow/borrow_status_screens.dart';
import '../screens/borrow/offer_screens.dart';
import '../screens/home/home_model.dart';
import '../screens/loans/loans_screens.dart';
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

/// Fills [session] from the API: who the borrower is, their ID check,
/// applications, offer and loans, and the Home state that follows.
Future<void> syncSession(Session session, Backend backend) async {
  final me = await backend.refreshMe();
  final phone = (me['phone_number'] ?? me['mobile_money_number'] ?? '') as String;
  final identity = me['identity_status'] as String? ?? 'not_started';

  final apps = ((await backend.api.request('GET', '/v1/me/loan-applications')
          as Map<String, dynamic>)['items'] as List)
      .cast<Map<String, dynamic>>();
  final loans = (await backend.api.request('GET', '/v1/me/loans') as List)
      .cast<Map<String, dynamic>>();

  session.phone = phone.startsWith('+') ? phone : (phone.isEmpty ? '' : '+$phone');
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
  if (identity != 'not_started') {
    try {
      final id = await backend.api.request('GET', '/v1/me/identity') as Map<String, dynamic>;
      session.nin = (id['nin_masked'] as String?) ?? '';
      session.identitySubmittedAt = _date(id['submitted_at']);
      session.identityDecidedAt = _date(id['decided_at']);
      session.identityRejection = id['rejection_reason'] as String?;
      final dob = DateTime.tryParse('${id['date_of_birth']}');
      session.dateOfBirth = dob == null ? '' : DateFormat('d MMMM y').format(dob);
    } catch (_) {}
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
          'offer_expired' => ApplicationStatus.expired,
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
        purpose: '',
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
    session.offer = LoanOffer(
      amount: _money(q['principal']),
      interest: _money(q['total_repayable']) - _money(q['principal']),
      dueDate: _date(q['first_due_date']) ?? DateTime.now(),
      payoutLabel: _label(session.phone),
      network: _label(session.phone).split(' ').first,
      expiresAt: _date(offer['expires_at']) ?? DateTime.now(),
    );
  }

  // Borrowing limit and level (the API owns the level policy).
  if (identity == 'verified') {
    try {
      final lim = await backend.api.request('GET', '/v1/me/borrowing-limit') as Map<String, dynamic>;
      session.limit = _money(lim['limit']);
      session.level = (lim['level'] as num?)?.toInt() ?? 1;
      final levels = (lim['levels'] as List? ?? const []).cast<Map<String, dynamic>>();
      if (levels.isNotEmpty) {
        levels.sort((a, b) => ((a['level'] as num?) ?? 0).compareTo((b['level'] as num?) ?? 0));
        session.levelLimits = [for (final l in levels) _money(l['limit'])];
      }
      session.howToIncrease = lim['how_to_increase'] as String?;
    } catch (_) {}
  } else {
    session.level = 1;
    session.limit = 0;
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

  final live = loans.where((l) => l['status'] != 'repaid').firstOrNull;
  final HomeView home;
  if (identity == 'not_started' || identity == 'in_progress' || identity == 'rejected') {
    home = HomeStates.verifyId;
  } else if (identity == 'pending') {
    home = HomeStates.idChecking;
  } else if (live != null) {
    home = switch (live['status']) {
      'awaiting_payout' => HomeStates.moneyOnWay,
      'payout_failed' => HomeStates.notSent,
      _ => ((live['days_overdue'] as num?) ?? 0) > 0
          ? HomeStates.paymentLate
          : HomeStates.loanActive,
    };
  } else if (offered != null) {
    home = HomeStates.offerReady;
  } else if (open != null) {
    home = HomeStates.requestChecking;
  } else {
    home = HomeStates.ready;
  }
  session.update(home: home);
  await backend.registerDevice();
}
