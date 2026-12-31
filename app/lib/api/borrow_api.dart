import 'dart:async';

import '../flow/borrow_flow.dart';
import '../screens/repay/repay_sheet.dart';
import 'backend.dart';
import 'credit_api.dart';

int _money(Object? v) => double.tryParse('${v ?? 0}')?.round() ?? 0;

/// Borrowing against the API: the borrower's level (limit and price),
/// applications, decisions, offer acceptance and payout.
class ApiBorrowGateway implements BorrowGateway {
  ApiBorrowGateway(this.backend);

  final Backend backend;
  /// The borrower's loan terms from their level (ADR 0032): limit, interest,
  /// fee and the allowed lengths (1 to 4 weeks).
  Map<String, dynamic>? _loanTerms;

  /// The latest application, as the API returned it.
  Map<String, dynamic>? application;

  List<int> get _terms =>
      ((_loanTerms?['allowed_terms'] as List?) ?? const [7, 14, 21, 28]).cast<num>().map((n) => n.toInt()).toList();

  double get _rate => double.tryParse('${_loanTerms?['monthly_interest_rate'] ?? 0}') ?? 0;

  Future<void> _loadTerms() async {
    _loanTerms = await backend.api.request('GET', '/v1/me/loan-terms') as Map<String, dynamic>;
  }

  @override
  Future<(int, int)> limits() async {
    await _loadTerms();
    return (_money(_loanTerms?['min_amount']), _money(_loanTerms?['max_amount']));
  }

  @override
  (int, int) get dayRange => (_terms.first, _terms.last);

  @override
  List<int> get allowedDays => _terms;

  bool get _weekly => _loanTerms?['repayment_style'] == 'weekly_instalments';

  int _term(int days) => _terms.reduce((a, b) => (a - days).abs() <= (b - days).abs() ? a : b);

  @override
  LoanQuote quote(int amount, int days) {
    final term = _term(days);
    final interest = (amount * _rate / 100 * term / 30).round();
    final fees = _fees(amount);
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day);
    return LoanQuote(
      amount: amount,
      days: term,
      interest: interest,
      fees: fees,
      monthlyRatePercent: _rate,
      lateFeePercent: double.tryParse('${_loanTerms?['late_fee_percent'] ?? 0}') ?? 0,
      dueDate: start.add(Duration(days: term)),
      payments: _weekly ? weeklyPayments(start, amount + interest, term) : const [],
    );
  }

  int _fees(int amount) {
    var total = 0;
    for (final f in ((_loanTerms?['fees'] as List?) ?? const []).cast<Map<String, dynamic>>()) {
      final v = double.tryParse('${f['value']}') ?? 0;
      total += f['kind'] == 'percentage' ? (amount * v / 100).round() : v.round();
    }
    return total;
  }

  @override
  Future<String> submit({required int amount, required int days, required String purpose}) async {
    // Always the latest price: the level or its prices may have changed (409 pricing_changed).
    await _loadTerms();
    application = await backend.api.request(
      'POST',
      '/v1/loan-applications',
      idempotent: true,
      body: {
        'product_id': _loanTerms!['terms_id'],
        'product_version': _loanTerms!['version'],
        'amount': '$amount',
        'currency': _loanTerms!['currency'] ?? 'UGX',
        'term': _term(days),
        'term_unit': _loanTerms!['term_unit'],
        'applicant': {'purpose': purpose},
      },
    ) as Map<String, dynamic>;
    return application!['id'] as String;
  }

  Future<Map<String, dynamic>?> _application(String id) async {
    final page = await backend.api.request('GET', '/v1/me/loan-applications') as Map<String, dynamic>;
    for (final a in (page['items'] as List).cast<Map<String, dynamic>>()) {
      if (a['id'] == id) return a;
    }
    return null;
  }

  @override
  Future<LoanDecision> decision(String reference) async {
    while (true) {
      try {
        final a = await _application(reference);
        final status = a?['status'];
        if (status == 'approved') {
          application = a;
          return const LoanDecision.approved();
        }
        if (status == 'rejected') {
          application = a;
          return const LoanDecision.declined(null);
        }
        if (status == 'offer_expired') return const LoanDecision.declined('This offer has expired.');
        if (status == 'offer_declined') return const LoanDecision.declined('You declined this offer.');
      } on ApiException {
        // Try again shortly.
      }
      await Future<void>.delayed(const Duration(seconds: 15));
    }
  }

  @override
  Future<void> acceptOffer(String reference) async {
    if (reference.isEmpty) {
      throw const ApiException('This offer is no longer open.', 409, 'offer_not_open');
    }
    final a = application?['id'] == reference && application?['status'] == 'approved'
        ? application
        : await _application(reference);
    if (a?['status'] == 'offer_accepted') {
      application = a;
      return;
    }
    if (a?['status'] != 'approved') {
      application = a;
      throw const ApiException('This offer is no longer open.', 409, 'offer_not_open');
    }
    final offer = a?['offer'] as Map<String, dynamic>?;
    if (offer == null) {
      throw const ApiException('This offer is no longer open.', 409, 'offer_not_open');
    }
    try {
      final updated = await backend.api.request(
        'POST',
        '/v1/loan-applications/$reference/offer/acceptance',
        idempotent: true,
        body: {
          'quote_total_repayable': (offer['quote'] as Map)['total_repayable'],
          'confirmation_text': offer['confirmation_text_required'],
        },
      );
      if (updated is Map<String, dynamic>) application = updated;
    } on ApiException catch (e) {
      if (e.status == 409) {
        final latest = await _application(reference);
        if (latest != null) application = latest;
        if (latest?['status'] == 'offer_accepted') return;
      }
      rethrow;
    }
  }

  @override
  Future<void> declineOffer(String applicationId) async {
    if (applicationId.isEmpty) {
      throw const ApiException('This offer is no longer open.');
    }
    await backend.api.request(
      'POST',
      '/v1/loan-applications/$applicationId/offer/decline',
      idempotent: true,
    );
  }

  @override
  Future<bool> payoutDelivered(String reference) async {
    for (var i = 0; i < 120; i++) {
      try {
        final loan = await backend.api.request('GET', '/v1/me/loans/$reference') as Map<String, dynamic>;
        if (loan['payout_status'] == 'succeeded' || loan['status'] == 'active') return true;
        if (loan['status'] == 'payout_failed') return false;
      } on ApiException {
        // Loan may not be open yet.
      }
      await Future<void>.delayed(const Duration(seconds: 10));
    }
    return false;
  }
}

/// Repayments against the API for the loan [loanId] returns.
class ApiRepayGateway implements RepayGateway {
  ApiRepayGateway(this.backend, this.loanId);

  final Backend backend;
  final String? Function() loanId;

  @override
  Future<PaymentResult> collectMobileMoney({required int amount, required String msisdn}) async {
    final id = loanId();
    if (id == null) return PaymentResult.failed;
    final loan = await backend.api.request(
      'POST',
      '/v1/me/loans/$id/repayments',
      idempotent: true,
      body: {'amount': '$amount', 'pay_from': msisdn},
    ) as Map<String, dynamic>;
    final paymentId = _newest(loan)?['id'];
    for (var i = 0; i < 36; i++) {
      await Future<void>.delayed(const Duration(seconds: 5));
      final now = await backend.api.request('GET', '/v1/me/loans/$id') as Map<String, dynamic>;
      final p = (now['payments'] as List).cast<Map<String, dynamic>>().where((p) => p['id'] == paymentId).firstOrNull;
      if (p?['status'] == 'succeeded') return PaymentResult.paid;
      if (p?['status'] == 'failed') return PaymentResult.failed;
    }
    return PaymentResult.failed;
  }

  @override
  Future<PaymentResult> payByCard({required int amount}) async => PaymentResult.failed;

  Map<String, dynamic>? _newest(Map<String, dynamic> loan) {
    final repayments = (loan['payments'] as List)
        .cast<Map<String, dynamic>>()
        .where((p) => p['kind'] == 'repayment')
        .toList()
      ..sort((a, b) => '${b['created_at']}'.compareTo('${a['created_at']}'));
    return repayments.firstOrNull;
  }
}
