import '../data/models/user_model.dart';
import '../providers/app_state.dart';

/// Where a borrower is, from first sign-in to a repaid loan.
enum BorrowerStage {
  setUp,
  idInReview,
  fixDetails,
  readyToBorrow,
  applicationInReview,
  offerReady,
  moneyOnTheWay,
  payoutFailed,
  active,
  overdue,
  repaid,
}

/// The stage, plus the loan or application it is about.
typedef BorrowerStatus = ({
  BorrowerStage stage,
  Map<String, dynamic>? loan,
  Map<String, dynamic>? application,
});

bool _offerOpen(Map<String, dynamic> application, DateTime now) {
  if (application['status'] != 'approved') return false;
  final expires = DateTime.tryParse(
    '${(application['offer'] as Map?)?['expires_at']}',
  );
  return expires == null || expires.isAfter(now);
}

BorrowerStatus borrowerStatus({
  required KycStatus kyc,
  required List<Map<String, dynamic>> loans,
  required List<Map<String, dynamic>> applications,
  DateTime? now,
}) {
  BorrowerStatus only(BorrowerStage stage) =>
      (stage: stage, loan: null, application: null);
  switch (kyc) {
    case KycStatus.notStarted || KycStatus.uploading:
      return only(BorrowerStage.setUp);
    case KycStatus.pending:
      return only(BorrowerStage.idInReview);
    case KycStatus.actionRequired:
      return only(BorrowerStage.fixDetails);
    case KycStatus.verified:
      break;
  }
  for (final loan in loans) {
    final stage = switch (loan['status']) {
      'awaiting_payout' => BorrowerStage.moneyOnTheWay,
      'payout_failed' => BorrowerStage.payoutFailed,
      'active' =>
        (loan['days_overdue'] as int? ?? 0) > 0
            ? BorrowerStage.overdue
            : BorrowerStage.active,
      _ => null,
    };
    if (stage != null) return (stage: stage, loan: loan, application: null);
  }
  final at = now ?? DateTime.now();
  for (final application in applications) {
    if (_offerOpen(application, at)) {
      return (
        stage: BorrowerStage.offerReady,
        loan: null,
        application: application,
      );
    }
  }
  for (final application in applications) {
    if (application['status'] == 'submitted' ||
        application['status'] == 'in_review') {
      return (
        stage: BorrowerStage.applicationInReview,
        loan: null,
        application: application,
      );
    }
  }
  for (final loan in loans) {
    if (loan['status'] == 'repaid') {
      return (stage: BorrowerStage.repaid, loan: loan, application: null);
    }
  }
  return only(BorrowerStage.readyToBorrow);
}

BorrowerStatus statusOf(AppState state) => borrowerStatus(
  kyc: state.currentUser.kycStatus,
  loans: state.loans,
  applications: state.applications,
);
