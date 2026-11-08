enum DisbursementStatus { idle, requested, processing, confirmed, failed }

enum RepaymentStatus { noneDue, active, gracePeriod, overdue, fullyPaid }

enum PayoutChannel { mtnMoMo, airtelMoney, bankAccount }

class LoanModel {
  final String id;
  final String referenceNumber;
  final double principalAmount;
  final double totalRepaymentAmount;
  final double amountPaid;
  final double remainingBalance;
  final String currency;
  final int tenorMonths;
  final DateTime dueDate;
  final DateTime createdAt;
  final DisbursementStatus disbursementStatus;
  final RepaymentStatus repaymentStatus;
  final PayoutChannel payoutChannel;
  final String destinationNumber;
  final String destinationAccountName;
  final String? disbursementTxnId;

  const LoanModel({
    required this.id,
    required this.referenceNumber,
    required this.principalAmount,
    required this.totalRepaymentAmount,
    this.amountPaid = 0.0,
    required this.remainingBalance,
    this.currency = 'UGX',
    required this.tenorMonths,
    required this.dueDate,
    required this.createdAt,
    this.disbursementStatus = DisbursementStatus.idle,
    this.repaymentStatus = RepaymentStatus.noneDue,
    this.payoutChannel = PayoutChannel.mtnMoMo,
    required this.destinationNumber,
    required this.destinationAccountName,
    this.disbursementTxnId,
  });

  LoanModel copyWith({
    String? id,
    String? referenceNumber,
    double? principalAmount,
    double? totalRepaymentAmount,
    double? amountPaid,
    double? remainingBalance,
    String? currency,
    int? tenorMonths,
    DateTime? dueDate,
    DateTime? createdAt,
    DisbursementStatus? disbursementStatus,
    RepaymentStatus? repaymentStatus,
    PayoutChannel? payoutChannel,
    String? destinationNumber,
    String? destinationAccountName,
    String? disbursementTxnId,
  }) {
    return LoanModel(
      id: id ?? this.id,
      referenceNumber: referenceNumber ?? this.referenceNumber,
      principalAmount: principalAmount ?? this.principalAmount,
      totalRepaymentAmount: totalRepaymentAmount ?? this.totalRepaymentAmount,
      amountPaid: amountPaid ?? this.amountPaid,
      remainingBalance: remainingBalance ?? this.remainingBalance,
      currency: currency ?? this.currency,
      tenorMonths: tenorMonths ?? this.tenorMonths,
      dueDate: dueDate ?? this.dueDate,
      createdAt: createdAt ?? this.createdAt,
      disbursementStatus: disbursementStatus ?? this.disbursementStatus,
      repaymentStatus: repaymentStatus ?? this.repaymentStatus,
      payoutChannel: payoutChannel ?? this.payoutChannel,
      destinationNumber: destinationNumber ?? this.destinationNumber,
      destinationAccountName:
          destinationAccountName ?? this.destinationAccountName,
      disbursementTxnId: disbursementTxnId ?? this.disbursementTxnId,
    );
  }
}
