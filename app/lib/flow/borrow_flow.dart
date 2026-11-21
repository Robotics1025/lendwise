import 'package:intl/intl.dart';

/// The cost of a loan for a given amount and period.
class LoanQuote {
  const LoanQuote({
    required this.amount,
    required this.days,
    required this.interest,
    required this.fees,
    required this.monthlyRatePercent,
    required this.dueDate,
  });

  final int amount;
  final int days;
  final int interest;
  final int fees;
  final double monthlyRatePercent;
  final DateTime dueDate;

  int get total => amount + interest + fees;
}

/// The lender's answer to a loan request.
class LoanDecision {
  const LoanDecision.approved() : approved = true, reason = null;
  const LoanDecision.declined(this.reason) : approved = false;

  final bool approved;

  /// Why the request was declined, in the borrower's words.
  final String? reason;
}

/// What the borrowing screens need from the backend.
abstract class BorrowGateway {
  /// Smallest and largest amount the borrower can ask for now.
  Future<(int min, int max)> limits();

  /// Shortest and longest repayment period, in days.
  (int, int) get dayRange;

  LoanQuote quote(int amount, int days);

  /// Sends the request; returns its reference.
  Future<String> submit({
    required int amount,
    required int days,
    required String purpose,
  });

  /// Waits for the decision on a request.
  Future<LoanDecision> decision(String reference);

  /// Waits until the payout reaches the borrower's mobile money.
  Future<bool> payoutDelivered(String reference);

  /// Accepts the open offer on the request [reference].
  Future<void> acceptOffer(String reference);
}

/// Product terms used until the API provides quotes (CLAUDE.md: test-only
/// product data, not approved lending policy).
class DevBorrowGateway implements BorrowGateway {
  DevBorrowGateway({DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  final DateTime Function() _clock;

  @override
  Future<(int, int)> limits() async => (50000, 400000);

  @override
  (int, int) get dayRange => (61, 90);

  @override
  LoanQuote quote(int amount, int days) {
    const rate = 2.5;
    final interest = (amount * rate / 100 * days / 30).round();
    final now = _clock();
    return LoanQuote(
      amount: amount,
      days: days,
      interest: interest,
      fees: 0,
      monthlyRatePercent: rate,
      dueDate: DateTime(now.year, now.month, now.day).add(Duration(days: days)),
    );
  }

  @override
  Future<String> submit({
    required int amount,
    required int days,
    required String purpose,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    return 'LN-${_clock().year}-0001';
  }

  @override
  Future<LoanDecision> decision(String reference) async {
    await Future<void>.delayed(const Duration(seconds: 8));
    return const LoanDecision.approved();
  }

  @override
  Future<bool> payoutDelivered(String reference) async {
    await Future<void>.delayed(const Duration(seconds: 6));
    return true;
  }

  @override
  Future<void> acceptOffer(String reference) async {}
}

class BorrowFlow {
  BorrowFlow(this.gateway);

  final BorrowGateway gateway;
  int min = 50000;
  int max = 400000;
  String digits = '';
  String? purpose;
  late int days = gateway.dayRange.$1;

  int get amount => int.tryParse(digits) ?? 0;
  LoanQuote get quote => gateway.quote(amount, days);

  void reset() {
    digits = '';
    purpose = null;
    days = gateway.dayRange.$1;
  }
}

final _ugx = NumberFormat('#,##0', 'en_US');

/// "300,000"
String ugx(int value) => _ugx.format(value);

/// "17 Jan 2027"
String shortDate(DateTime d) => DateFormat('d MMM y').format(d);
