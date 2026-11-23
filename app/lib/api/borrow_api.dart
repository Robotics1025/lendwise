import 'dart:async';

import '../flow/borrow_flow.dart';
import '../screens/repay/repay_sheet.dart';
import 'backend.dart';
import 'credit_api.dart';

int _money(Object? v) => double.tryParse('${v ?? 0}')?.round() ?? 0;

/// Borrowing against the API: the borrower's limit, the published day product,
/// applications, decisions, offer acceptance and payout.
class ApiBorrowGateway implements BorrowGateway {
  ApiBorrowGateway(this.backend);

  final Backend backend;
  Map<String, dynamic>? _product;

  /// The latest application, as the API returned it.
  Map<String, dynamic>? application;

  List<int> get _terms =>
      ((_product?['allowed_terms'] as List?) ?? const [61, 75, 90]).cast<num>().map((n) => n.toInt()).toList();

  double get _rate => double.tryParse('${_product?['monthly_interest_rate'] ?? 2.5}') ?? 2.5;

  Future<void> _loadProduct() async {
    final products = (await backend.api.request('GET', '/v1/loan-products/published') as List)
        .cast<Map<String, dynamic>>();
    // The short-term product: day terms, weekly payments preferred (ADR 0027).
    final day = products.where((p) => p['term_unit'] == 'day').toList()
      ..sort((a, b) => (a['repayment_style'] == 'weekly_instalments' ? 0 : 1)
          .compareTo(b['repayment_style'] == 'weekly_instalments' ? 0 : 1));
    _product = day.isNotEmpty ? day.first : products.first;
  }

  @override
  Future<(int, int)> limits() async {
    await _loadProduct();
    final limit = await backend.api.request('GET', '/v1/me/borrowing-limit') as Map<String, dynamic>;
    final min = _money(_product?['min_amount']);
    final max = [_money(limit['limit']), _money(_product?['max_amount'])].reduce((a, b) => a < b ? a : b);
    return (min, max);
  }

  @override
  (int, int) get dayRange => (_terms.first, _terms.last);

  @override
  List<int> get allowedDays => _terms;

  bool get _weekly => _product?['repayment_style'] == 'weekly_instalments';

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
      dueDate: start.add(Duration(days: term)),
      payments: _weekly ? weeklyPayments(start, amount + interest, term) : const [],
    );
  }

  int _fees(int amount) {
    var total = 0;
    for (final f in ((_product?['fees'] as List?) ?? const []).cast<Map<String, dynamic>>()) {
      final v = double.tryParse('${f['value']}') ?? 0;
      total += f['kind'] == 'percentage' ? (amount * v / 100).round() : v.round();
    }
    return total;
  }

  @override
  Future<String> submit({required int amount, required int days, required String purpose}) async {
    if (_product == null) await _loadProduct();
    application = await backend.api.request(
      'POST',
      '/v1/loan-applications',
      idempotent: true,
      body: {
        'product_id': _product!['product_id'],
        'product_version': _product!['version'],
        'amount': '$amount',
        'currency': _product!['currency'] ?? 'UGX',
        'term': _term(days),
        'term_unit': _product!['term_unit'],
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
      } on ApiException {
        // Try again shortly.
      }
      await Future<void>.delayed(const Duration(seconds: 15));
    }
  }

  @override
  Future<void> acceptOffer(String reference) async {
    final a = application?['id'] == reference ? application : await _application(reference);
    final offer = a?['offer'] as Map<String, dynamic>?;
    if (offer == null) throw const ApiException('This offer is no longer open.');
    await backend.api.request(
      'POST',
      '/v1/loan-applications/$reference/offer/acceptance',
      idempotent: true,
      body: {
        'quote_total_repayable': (offer['quote'] as Map)['total_repayable'],
        'confirmation_text': offer['confirmation_text_required'],
      },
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
