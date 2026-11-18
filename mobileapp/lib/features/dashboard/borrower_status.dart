import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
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
    // Few words: a label, one big figure, one short line and at most two actions.
    final (
      Tone tone,
      String eyebrow,
      Object value,
      String caption,
      String? action,
      VoidCallback? onAction,
      String? secondary,
      VoidCallback? onSecondary,
    ) = switch (status.stage) {
      BorrowerStage.setUp => (
        Tone.positive,
        'Get started',
        maxAmount ?? 'Quick loans',
        'Verify your ID to start borrowing',
        'Start now',
        () => push('/kyc/documents'),
        null,
        null,
      ),
      BorrowerStage.idInReview => (
        Tone.warning,
        'Checking your ID',
        'Almost there',
        'Usually less than a day',
        null,
        null,
        'Help',
        () => push('/profile/help'),
      ),
      BorrowerStage.fixDetails => (
        Tone.danger,
        'Action needed',
        'Check your ID',
        'We could not read your photos',
        'Fix now',
        () => push('/kyc/documents'),
        'Help',
        () => push('/profile/help'),
      ),
      BorrowerStage.readyToBorrow => (
        Tone.positive,
        'Ready to borrow',
        limit ?? 'Your credit line',
        'See the full cost before you apply',
        'Borrow',
        borrow,
        null,
        null,
      ),
      BorrowerStage.applicationInReview => (
        Tone.warning,
        'Under review',
        application?['amount'] ?? '',
        'We will notify you with the decision',
        'View',
        () => push('/applications/${application?['id']}'),
        null,
        null,
      ),
      BorrowerStage.offerReady => (
        Tone.positive,
        'Offer ready',
        application?['amount'] ?? '',
        'Accept before it expires',
        'Review offer',
        () => push('/applications/${application?['id']}'),
        null,
        null,
      ),
      BorrowerStage.moneyOnTheWay => (
        Tone.positive,
        'On the way',
        loan?['amount_received'] ?? '',
        'Sending to ${loan?['pay_to']}',
        'View',
        () => push('/loans/${loan?['id']}'),
        null,
        null,
      ),
      BorrowerStage.payoutFailed => (
        Tone.danger,
        'Payout failed',
        loan?['amount_received'] ?? '',
        'You owe nothing until it arrives',
        'Get help',
        () => push('/loans/${loan?['id']}/payout-help'),
        null,
        null,
      ),
      BorrowerStage.active => (
        Tone.positive,
        'To repay',
        loan?['balance'] ?? '',
        loan?['next_due_amount'] == null
            ? loanHeadline(loan!)
            : 'Next ${shillings(loan?['next_due_amount'])} · ${shortDate(loan?['next_due_date'])}',
        'Repay',
        () => showRepaySheet(context, appState, loan!),
        'Details',
        () => showLoanSheet(context, appState, loan!),
      ),
      BorrowerStage.overdue => (
        Tone.danger,
        '${loan?['days_overdue']} days overdue',
        loan?['amount_overdue'] ?? '',
        'Pay now to keep your limit',
        'Repay now',
        () => showRepaySheet(context, appState, loan!),
        'What this means',
        () => push('/loans/${loan?['id']}/overdue'),
      ),
      BorrowerStage.repaid => (
        Tone.positive,
        'Loan repaid',
        'Well done!',
        'Borrow again any time',
        'Borrow again',
        borrow,
        null,
        null,
      ),
    };
    final lead = switch (status.stage) {
      BorrowerStage.setUp when maxAmount != null => 'Borrow up to',
      BorrowerStage.readyToBorrow when limit != null => 'You can borrow up to',
      _ => null,
    };
    final accent = switch (tone) {
      Tone.danger => const Color(0xFFFF6B6B),
      Tone.warning => const Color(0xFFFFC857),
      _ => context.lw.brandMint,
    };
    final pulsing =
        tone != Tone.positive ||
        status.stage == BorrowerStage.moneyOnTheWay ||
        status.stage == BorrowerStage.offerReady;
    // Every stage uses the same bank-card shape (ISO ID-1, 85.6 x 54 mm), so the card
    // keeps its size as the borrower moves between stages. It grows only when large
    // text needs more room.
    return LayoutBuilder(
      builder: (context, box) => Container(
        key: ValueKey('status-${status.stage.name}'),
        width: double.infinity,
        constraints: BoxConstraints(
          minHeight: box.maxWidth.isFinite ? box.maxWidth / 1.586 : 200,
        ),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(26),
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF0B2239), Color(0xFF123B52)],
          ),
          boxShadow: softShadow(context),
        ),
        child: Stack(
          children: [
            Positioned(
              right: -60,
              top: -70,
              child: _Glow(color: accent, size: 230),
            ),
            Positioned(
              left: -70,
              bottom: -90,
              child: _Glow(color: const Color(0xFF3B82F6), size: 200),
            ),
            // Faint card lines, like a bank card's pattern.
            Positioned.fill(
              child: IgnorePointer(child: CustomPaint(painter: _CardLines())),
            ),
            const Positioned(
              right: 20,
              top: 20,
              child: LendwiseMark(size: 26, color: Colors.white),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 22, 24, 22),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 40),
                    child: _Eyebrow(
                      text: eyebrow,
                      color: accent,
                      pulsing: pulsing,
                    ),
                  ),
                  const SizedBox(height: 22),
                  // Says plainly that the figure is a ceiling, not money already given.
                  if (lead != null)
                    Text(
                      lead,
                      style: const TextStyle(
                        color: Color(0xFFB9C6D3),
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  _BigValue(value),
                  const SizedBox(height: 4),
                  Text(
                    caption,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFFB9C6D3),
                      fontSize: 15,
                    ),
                  ),
                  if (status.stage == BorrowerStage.active && loan != null) ...[
                    const SizedBox(height: 14),
                    _Progress(loan: loan),
                  ],
                  if (action != null || secondary != null) ...[
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        if (action != null)
                          Flexible(
                            child: PressScale(
                              child: FilledButton(
                                style: FilledButton.styleFrom(
                                  backgroundColor: accent,
                                  foregroundColor: const Color(0xFF0B2239),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 26,
                                    vertical: 14,
                                  ),
                                  textStyle: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                onPressed: onAction,
                                child: Text(
                                  action,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                          ),
                        const Spacer(),
                        if (secondary != null)
                          Flexible(
                            child: TextButton.icon(
                              onPressed: onSecondary,
                              iconAlignment: IconAlignment.end,
                              icon: const Icon(
                                Icons.chevron_right_rounded,
                                color: Colors.white,
                              ),
                              label: Text(
                                secondary,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CardLines extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white.withValues(alpha: 0.05)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;
    for (var i = 0; i < 6; i++) {
      final r = size.height * (0.55 + i * 0.16);
      canvas.drawCircle(Offset(size.width * 1.05, size.height * 1.1), r, paint);
    }
  }

  @override
  bool shouldRepaint(_CardLines oldDelegate) => false;
}

/// A soft coloured light in the card's corner.
class _Glow extends StatelessWidget {
  final Color color;
  final double size;
  const _Glow({required this.color, required this.size});

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: RadialGradient(
          colors: [color.withValues(alpha: 0.35), color.withValues(alpha: 0)],
        ),
      ),
    ),
  );
}

/// A small pill with a dot that breathes while something is in progress.
class _Eyebrow extends StatefulWidget {
  final String text;
  final Color color;
  final bool pulsing;
  const _Eyebrow({
    required this.text,
    required this.color,
    required this.pulsing,
  });

  @override
  State<_Eyebrow> createState() => _EyebrowState();
}

class _EyebrowState extends State<_Eyebrow>
    with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = MediaQuery.disableAnimationsOf(context);
    if (widget.pulsing && !still) {
      _pulse.repeat(reverse: true);
    } else {
      _pulse.stop();
    }
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(10, 6, 12, 6),
    decoration: BoxDecoration(
      color: Colors.white.withValues(alpha: 0.08),
      borderRadius: BorderRadius.circular(30),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        FadeTransition(
          opacity: Tween(begin: 0.35, end: 1.0).animate(_pulse),
          child: Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              color: widget.color,
              shape: BoxShape.circle,
            ),
          ),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            widget.text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: widget.color,
              fontSize: 14,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    ),
  );
}

/// The card's main figure. Amounts count up when they appear or change.
class _BigValue extends StatelessWidget {
  final Object value;
  const _BigValue(this.value);

  @override
  Widget build(BuildContext context) {
    const style = TextStyle(
      color: Colors.white,
      fontSize: 34,
      fontWeight: FontWeight.w800,
      height: 1.1,
    );
    final text = '$value';
    final amount = double.tryParse(text.replaceAll(RegExp(r'[^0-9.]'), ''));
    final isMoney =
        amount != null &&
        (text.startsWith('UGX') || double.tryParse(text) != null);
    if (!isMoney) return Text(text, style: style);
    final still = MediaQuery.disableAnimationsOf(context);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: still ? amount : 0, end: amount),
      duration: const Duration(milliseconds: 900),
      curve: Curves.easeOutCubic,
      builder: (_, current, _) => FittedBox(
        fit: BoxFit.scaleDown,
        alignment: Alignment.centerLeft,
        child: Text(shillings(current.round()), style: style),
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
        // A bright bar on a light track, readable on the dark card.
        ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: Container(
            height: 8,
            color: Colors.white.withValues(alpha: 0.16),
            alignment: Alignment.centerLeft,
            child: TweenAnimationBuilder<double>(
              tween: Tween(
                begin: 0,
                end: total == 0 ? 0 : (paid / total).clamp(0, 1),
              ),
              duration: const Duration(milliseconds: 900),
              curve: Curves.easeOutCubic,
              builder: (_, value, _) => FractionallySizedBox(
                widthFactor: value == 0 ? 0.02 : value,
                child: Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(8),
                    gradient: const LinearGradient(
                      colors: [Color(0xFF22D172), Color(0xFF8EF0B8)],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          '${shillings(loan['paid'])} paid of ${shillings(loan['total_repayable'])}',
          style: const TextStyle(color: Color(0xFFB9C6D3), fontSize: 14),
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
