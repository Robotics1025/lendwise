import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';
import 'home_screen.dart';
import 'loan_widgets.dart';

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

/// The Home card that follows the borrower through every stage.
class BorrowerStatusCard extends StatelessWidget {
  final AppState appState;
  final String? limit;
  final String? maxAmount;
  const BorrowerStatusCard({
    super.key,
    required this.appState,
    this.limit,
    this.maxAmount,
  });

  @override
  Widget build(BuildContext context) {
    final status = statusOf(appState);
    final loan = status.loan;
    final application = status.application;
    void push(String path) => context.push(path);
    void borrow() => startBorrowing(context, appState);
    final (
      DuoIcon icon,
      Tone tone,
      String eyebrow,
      String title,
      String body,
      String? action,
      VoidCallback? onAction,
      String? secondary,
      VoidCallback? onSecondary,
    ) = switch (status.stage) {
      BorrowerStage.setUp => (
        PhosphorIconsDuotone.identificationCard,
        Tone.positive,
        'Step 1 of 2',
        'Borrow money fast',
        maxAmount == null
            ? 'Set up your account with your National ID and a selfie. It takes about five minutes.'
            : 'Get up to $maxAmount once you set up your account with your National ID and a selfie.',
        'Start now',
        () => push('/kyc/documents'),
        null,
        null,
      ),
      BorrowerStage.idInReview => (
        PhosphorIconsDuotone.scan,
        Tone.neutral,
        'Almost there',
        'We are checking your ID',
        'This usually takes less than a day. We will notify you as soon as you can borrow.',
        null,
        null,
        'Need help?',
        () => push('/profile/help'),
      ),
      BorrowerStage.fixDetails => (
        PhosphorIconsDuotone.warning,
        Tone.warning,
        'Action needed',
        'Please check your details',
        'We could not confirm your ID. Upload clear photos so we can finish your account.',
        'Fix details',
        () => push('/kyc/documents'),
        'Contact us',
        () => push('/profile/help'),
      ),
      BorrowerStage.readyToBorrow => (
        PhosphorIconsDuotone.wallet,
        Tone.positive,
        'Ready when you are',
        'Draw your credit line',
        limit == null
            ? 'Choose how much you need. You see the full cost before you apply.'
            : 'Up to $limit. You see the full cost before you apply.',
        'Draw now',
        borrow,
        'Get higher amounts',
        () => push('/credit/level'),
      ),
      BorrowerStage.applicationInReview => (
        PhosphorIconsDuotone.hourglass,
        Tone.neutral,
        'Application received',
        'We are reviewing your request',
        'Your request for ${shillings(application?['amount'])} is with our team. We will notify you with the decision.',
        'View application',
        () => push('/dashboard/menu/applications'),
        null,
        null,
      ),
      BorrowerStage.offerReady => (
        PhosphorIconsDuotone.sealCheck,
        Tone.positive,
        'Good news',
        'Your offer is ready',
        'Review the amount, cost and payment dates, then accept before it expires.',
        'Review offer',
        () => push('/applications/${application?['id']}'),
        null,
        null,
      ),
      BorrowerStage.moneyOnTheWay => (
        PhosphorIconsDuotone.paperPlaneTilt,
        Tone.positive,
        'Approved',
        'Your money is on the way',
        '${shillings(loan?['amount_received'])} is being sent to ${loan?['pay_to']}.',
        'View loan',
        () => push('/loans/${loan?['id']}'),
        null,
        null,
      ),
      BorrowerStage.payoutFailed => (
        PhosphorIconsDuotone.warningCircle,
        Tone.danger,
        'We are on it',
        'We could not send your money',
        'Nothing is owed until the money reaches you. Our team will contact you.',
        'Get help',
        () => push('/loans/${loan?['id']}/payout-help'),
        null,
        null,
      ),
      BorrowerStage.active => (
        PhosphorIconsDuotone.calendarDots,
        Tone.positive,
        'Amount to repay',
        shillings(loan?['balance']),
        loan?['next_due_amount'] == null
            ? loanHeadline(loan!)
            : 'Next payment ${shillings(loan?['next_due_amount'])} by ${shortDate(loan?['next_due_date'])}.',
        'Repay',
        () => showRepaySheet(context, appState, loan!),
        'Loan details',
        () => push('/loans/${loan?['id']}'),
      ),
      BorrowerStage.overdue => (
        PhosphorIconsDuotone.warningCircle,
        Tone.danger,
        '${loan?['days_overdue']} days overdue',
        shillings(loan?['amount_overdue']),
        'Paying now keeps your limit growing. Talk to us if you need more time.',
        'Repay now',
        () => showRepaySheet(context, appState, loan!),
        'What this means',
        () => push('/loans/${loan?['id']}/overdue'),
      ),
      BorrowerStage.repaid => (
        PhosphorIconsDuotone.confetti,
        Tone.positive,
        'Loan repaid',
        'Well done!',
        'Paying on time helps you unlock higher amounts. Borrow again whenever you need.',
        'Borrow again',
        borrow,
        'See your level',
        () => push('/credit/level'),
      ),
    };
    final danger = tone == Tone.danger;
    return Container(
      key: ValueKey('status-${status.stage.name}'),
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: context.isDark ? context.lw.surfaceRaised : context.lw.surface,
        borderRadius: BorderRadius.circular(22),
        border: danger
            ? Border.all(color: context.lw.danger.withValues(alpha: 0.5))
            : null,
        boxShadow: softShadow(context),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 46,
                height: 46,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: context.toneWash(tone),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: BrandIcon(
                  icon,
                  color: context.toneColor(tone),
                  size: 26,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  eyebrow,
                  style: TextStyle(
                    color: context.toneColor(tone),
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            title,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 27,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            body,
            style: TextStyle(
              color: context.lw.textMuted,
              fontSize: 16,
              height: 1.4,
            ),
          ),
          if (status.stage == BorrowerStage.active && loan != null) ...[
            const SizedBox(height: 14),
            _Progress(loan: loan),
          ],
          if (action != null) ...[
            const SizedBox(height: 20),
            Row(
              children: [
                if (secondary != null)
                  Expanded(
                    child: TextButton(
                      onPressed: onSecondary,
                      child: Text(
                        secondary,
                        style: TextStyle(
                          color: danger
                              ? context.lw.danger
                              : context.lw.brandGreenText,
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  )
                else
                  const Spacer(),
                PressScale(
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: danger
                          ? context.lw.danger
                          : context.lwPrimary,
                      foregroundColor: danger
                          ? (context.isDark
                                ? context.lw.brandNavy
                                : Colors.white)
                          : context.lwOnPrimary,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 28,
                        vertical: 16,
                      ),
                      textStyle: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    onPressed: onAction,
                    child: Text(action),
                  ),
                ),
              ],
            ),
          ] else if (secondary != null) ...[
            const SizedBox(height: 8),
            TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              onPressed: onSecondary,
              child: Text(
                secondary,
                style: TextStyle(color: context.lw.brandGreenText),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _Progress extends StatelessWidget {
  final Map<String, dynamic> loan;
  const _Progress({required this.loan});

  @override
  Widget build(BuildContext context) {
    final total = double.tryParse('${loan['total_repayable']}') ?? 0;
    final paid = double.tryParse('${loan['paid']}') ?? 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GlowProgress(value: total == 0 ? 0 : paid / total),
        const SizedBox(height: 8),
        Text(
          '${shillings(loan['paid'])} paid of ${shillings(loan['total_repayable'])}',
          style: TextStyle(color: context.lw.textMuted, fontSize: 14),
        ),
      ],
    );
  }
}

/// A red strip for an overdue loan, shown above other content.
class OverdueBanner extends StatelessWidget {
  final Map<String, dynamic>? loan;
  const OverdueBanner({super.key, required this.loan});

  @override
  Widget build(BuildContext context) {
    final current = loan;
    if (current == null ||
        current['status'] != 'active' ||
        (current['days_overdue'] as int? ?? 0) <= 0) {
      return const SizedBox.shrink();
    }
    return NoticeBanner(
      key: const ValueKey('overdue-banner'),
      icon: LucideIcons400.circleAlert,
      tone: Tone.danger,
      message:
          '${shillings(current['amount_overdue'])} is ${current['days_overdue']} days overdue. Tap to see your options.',
      onTap: () => context.push('/loans/${current['id']}/overdue'),
    );
  }
}
