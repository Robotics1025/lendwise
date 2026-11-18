import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart' hide Flow;
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart' show shillings;
import '../../data/models/user_model.dart';
import '../../data/push_messaging.dart';
import '../../features/dashboard/borrower_status.dart';
import '../../features/dashboard/home_screen.dart' show startBorrowing;
import '../../features/dashboard/loan_widgets.dart'
    show showRepaySheet, shortDate;
import '../../features/dashboard/recent_activity.dart';
import '../../features/notifications/push_prompt.dart';
import '../../providers/app_state.dart';
import '../design/components.dart';
import '../design/tokens.dart';

/// Figma H1 to H9: the greeting, one card for where the borrower is, four quick actions,
/// the level card and recent activity.
class HomePage extends StatefulWidget {
  final AppState appState;
  const HomePage({super.key, required this.appState});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> with WidgetsBindingObserver {
  Uint8List? _avatar;

  AppState get _state => widget.appState;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_refresh());
    _state.loadAvatar().then((bytes) {
      if (mounted) setState(() => _avatar = bytes);
    }, onError: (_) {});
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await Future<void>.delayed(const Duration(milliseconds: 900));
      if (mounted && _state.push is! NoPushMessaging) {
        await maybeAskForPush(context, _state);
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_refresh());
  }

  Future<void> _refresh() async {
    try {
      await _state.refreshAccount();
    } catch (_) {}
    await Future.wait([
      if (_state.currentUser.kycStatus == KycStatus.verified) ...[
        _state.refreshDashboard().catchError((_) {}),
        _state.fetchBorrowingLimit().then((_) {}).catchError((_) {}),
      ],
      _state.notifications.refresh().catchError((_) {}),
    ]);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_state, _state.notifications]),
    builder: (context, _) {
      final status = statusOf(_state);
      final verified = _state.currentUser.kycStatus == KycStatus.verified;
      return ColoredBox(
        color: Lw.background,
        child: SafeArea(
          bottom: false,
          child: Column(
            children: [
              // Fixed header: greeting and bell stay while the page scrolls.
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
                child: _greeting(),
              ),
              Expanded(
                child: RefreshIndicator(
                  color: Lw.green,
                  onRefresh: _refresh,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    // Room for the floating navigation bar.
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 120),
                    children: [
                      LwRise(
                        child: _HomeCard(appState: _state, status: status),
                      ),
                      const SizedBox(height: 22),
                      LwRise(delay: 80, child: _quickActions(status, verified)),
                      const SizedBox(height: 22),
                      if (verified) ...[
                        LwRise(delay: 140, child: _levelCard(status)),
                        const SizedBox(height: 26),
                        LwRise(delay: 200, child: _activity()),
                      ] else
                        LwRise(delay: 140, child: _howItWorks()),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );

  Widget _greeting() {
    final name = _state.currentUser.fullName.trim();
    final unread = _state.notifications.unreadCount;
    return Row(
      children: [
        CircleAvatar(
          radius: 22,
          backgroundColor: Lw.tint,
          backgroundImage: _avatar == null ? null : MemoryImage(_avatar!),
          child: _avatar == null
              ? Text(
                  name.isEmpty ? '?' : name[0].toUpperCase(),
                  style: lwText(
                    18,
                    weight: FontWeight.w700,
                    color: Lw.greenText,
                  ),
                )
              : null,
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Welcome back', style: lwText(13, color: Lw.muted)),
              Text(
                name.isEmpty ? 'Hello' : name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: lwText(19, weight: FontWeight.w700),
              ),
            ],
          ),
        ),
        Semantics(
          button: true,
          label: unread == 0 ? 'Notifications' : '$unread new notifications',
          excludeSemantics: true,
          child: GestureDetector(
            onTap: () => context.push('/notifications'),
            child: Container(
              width: 44,
              height: 44,
              decoration: const BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
              ),
              child: Stack(
                alignment: Alignment.center,
                children: [
                  const Icon(LucideIcons400.bell, size: 21, color: Lw.ink),
                  if (unread > 0)
                    Positioned(
                      top: 10,
                      right: 11,
                      child: Container(
                        width: 9,
                        height: 9,
                        decoration: BoxDecoration(
                          color: Lw.danger,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 1.5),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _quickActions(BorrowerStatus status, bool verified) {
    final level = _state.limitDetails?['level'] as int?;
    final limit = _state.limitDetails?['limit'] ?? _state.borrowingLimit;
    final loan = status.loan;
    final repayable =
        status.stage == BorrowerStage.active ||
        status.stage == BorrowerStage.overdue;
    final canBorrow =
        verified &&
        (status.stage == BorrowerStage.readyToBorrow ||
            status.stage == BorrowerStage.repaid);
    final borrowNote = !verified
        ? 'After ID check'
        : canBorrow
        ? (limit == null ? 'Get money' : 'Up to ${_short(limit)}')
        : 'After repaying';
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        _QuickAction(
          icon: LucideIcons400.plus,
          label: 'Borrow',
          note: borrowNote,
          onTap: canBorrow ? () => startBorrowing(context, _state) : null,
        ),
        _QuickAction(
          icon: LucideIcons400.arrowUp,
          label: 'Repay',
          note: repayable
              ? 'Due ${shortDate(loan?['next_due_date'] ?? loan?['due_date'])}'
              : 'No loan yet',
          onTap: repayable
              ? () => showRepaySheet(context, _state, loan!)
              : null,
          nudge: true,
        ),
        _QuickAction(
          icon: LucideIcons400.star,
          label: 'My level',
          note: level == null ? 'Start: Level 1' : 'Level $level',
          onTap: verified ? () => context.push('/credit/level') : null,
        ),
        _QuickAction(
          icon: LucideIcons400.gift,
          label: 'Invite',
          note: 'Share code',
          onTap: () => context.push('/invite'),
        ),
      ],
    );
  }

  String _short(Object amount) {
    final text = shillings(amount);
    return text.replaceFirst('UGX ', '');
  }

  Widget _levelCard(BorrowerStatus status) {
    final details = _state.limitDetails;
    final level = details?['level'] as int?;
    final levels = (details?['levels'] as List?) ?? const [];
    final limit = details?['limit'];
    final next = details?['next_limit'];
    final loan = status.loan;
    final repaying = status.stage == BorrowerStage.active;
    final hint = next == null
        ? 'You are at the top level.'
        : repaying
        ? 'Repay by ${shortDate(loan?['next_due_date'] ?? loan?['due_date'])} to reach '
              'Level ${(level ?? 0) + 1} and borrow up to ${shillings(next)}.'
        : 'Repay your next loan on time to reach Level ${(level ?? 0) + 1} '
              'and borrow up to ${shillings(next)}.';
    return LwPanel(
      onTap: () => context.push('/credit/level'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: const BoxDecoration(
                  color: Lw.tint,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  LucideIcons400.star,
                  size: 18,
                  color: Lw.green,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Your level',
                      style: lwText(
                        12,
                        weight: FontWeight.w500,
                        color: Lw.muted,
                      ),
                    ),
                    Text(
                      level == null
                          ? 'Your level'
                          : 'Level $level of ${levels.length} · ${shillings(limit)}',
                      style: lwText(15, weight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
              const Icon(
                LucideIcons400.chevronRight,
                size: 18,
                color: Lw.muted,
              ),
            ],
          ),
          if (levels.isNotEmpty) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                for (var i = 0; i < levels.length; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  Expanded(
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: i < (level ?? 0) ? 1 : 0),
                      duration: Duration(milliseconds: 300 + 120 * i),
                      curve: Curves.easeOut,
                      builder: (_, v, _) => Container(
                        height: 8,
                        decoration: BoxDecoration(
                          color: Color.lerp(Lw.tint, Lw.green, v),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
          const SizedBox(height: 12),
          Text(hint, style: lwText(13, color: Lw.muted)),
        ],
      ),
    );
  }

  Widget _activity() {
    final items = recentActivity(_state, limit: 4);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LwSectionHeader(
          'Recent activity',
          action: 'See all',
          onAction: () => context.push('/transactions'),
        ),
        const SizedBox(height: 12),
        LwPanel(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: items.isEmpty
              ? Padding(
                  padding: const EdgeInsets.symmetric(vertical: 20),
                  child: Text(
                    'Your loans and payments will show here.',
                    style: lwText(14, color: Lw.muted),
                  ),
                )
              : Column(
                  children: [
                    for (var i = 0; i < items.length; i++)
                      _ActivityLine(
                        item: items[i],
                        last: i == items.length - 1,
                      ),
                  ],
                ),
        ),
      ],
    );
  }

  Widget _howItWorks() {
    const steps = [
      (
        LucideIcons400.idCard,
        'Verify your ID once',
        'Photos, a selfie and a few questions',
      ),
      (
        LucideIcons400.banknote,
        'Borrow up to your level',
        'Paid to your MTN or Airtel number',
      ),
      (
        LucideIcons400.clock,
        'Repay any amount, any time',
        'Before your date. On time moves you up a level',
      ),
    ];
    return LwPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'How LendWise works',
            style: lwText(16, weight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          for (final (icon, title, body) in steps)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: Lw.tint,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(icon, size: 20, color: Lw.greenText),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: lwText(15, weight: FontWeight.w600)),
                        Text(body, style: lwText(13, color: Lw.muted)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// The Home card for each stage, in bank-card proportions.
class _HomeCard extends StatelessWidget {
  final AppState appState;
  final BorrowerStatus status;
  const _HomeCard({required this.appState, required this.status});

  @override
  Widget build(BuildContext context) {
    final loan = status.loan;
    final app = status.application;
    final limitDetails = appState.limitDetails;
    final level = limitDetails?['level'] as int?;
    final limit = limitDetails?['limit'] ?? appState.borrowingLimit;
    void push(String path) => context.push(path);
    const green = Lw.heroGradient;
    const blue = LinearGradient(
      begin: Alignment(-0.8, -1),
      end: Alignment(0.8, 1),
      colors: [Color(0xFF3B82F6), Color(0xFF1E3A8A)],
    );
    const amber = LinearGradient(
      begin: Alignment(-0.8, -1),
      end: Alignment(0.8, 1),
      colors: [Color(0xFFF59E0B), Color(0xFFB45309)],
    );
    const red = LinearGradient(
      begin: Alignment(-0.8, -1),
      end: Alignment(0.8, 1),
      colors: [Color(0xFFEF4444), Color(0xFF991B1B)],
    );
    const orange = LinearGradient(
      begin: Alignment(-0.8, -1),
      end: Alignment(0.8, 1),
      colors: [Color(0xFFF97316), Color(0xFF9A3412)],
    );
    final total = double.tryParse('${loan?['total_repayable'] ?? ''}');
    final balance = double.tryParse('${loan?['balance'] ?? ''}');
    final repaidShare = total == null || balance == null || total == 0
        ? null
        : ((total - balance) / total).clamp(0.0, 1.0);
    final (
      Gradient bg,
      String label,
      String? pill,
      String big,
      String caption,
      double? progress,
      String? action,
      VoidCallback? onAction,
    ) = switch (status.stage) {
      BorrowerStage.setUp => (
        green,
        'Get started',
        null,
        'Verify your ID',
        '3 photos and a few questions. About 5 minutes.',
        null,
        'Verify my ID',
        () => push('/kyc/documents'),
      ),
      BorrowerStage.idInReview => (
        blue,
        'Your ID',
        'Checking',
        'We are checking it',
        'Usually done the same day. We will notify you.',
        null,
        null,
        null,
      ),
      BorrowerStage.fixDetails => (
        red,
        'Action needed',
        'Fix',
        'Check your ID',
        'We could not confirm your details. It takes a minute.',
        null,
        'Fix my details',
        () => push('/kyc/documents'),
      ),
      BorrowerStage.readyToBorrow || BorrowerStage.repaid => (
        green,
        status.stage == BorrowerStage.repaid
            ? 'Loan repaid. You can borrow up to'
            : 'You can borrow up to',
        level == null ? null : 'Level $level',
        limit == null ? 'Your credit line' : shillings(limit),
        'Paid to your mobile money · repay any amount, any time',
        null,
        'Get money',
        () => startBorrowing(context, appState),
      ),
      BorrowerStage.applicationInReview => (
        amber,
        'Your request',
        'Checking',
        shillings(app?['amount']),
        'We will send you a notification with the answer.',
        null,
        'View request',
        () => push('/applications/${app?['id']}'),
      ),
      BorrowerStage.offerReady => (
        green,
        'Your offer is ready',
        'Approved',
        shillings(app?['amount']),
        'Review it and accept before it expires.',
        null,
        'Review offer',
        () => push('/applications/${app?['id']}'),
      ),
      BorrowerStage.moneyOnTheWay => (
        green,
        'Money on the way',
        'Sending',
        shillings(loan?['amount_received']),
        'To ${loan?['pay_to'] ?? 'your number'} · we will tell you when it lands',
        null,
        'View loan',
        () => push('/loans/${loan?['id']}'),
      ),
      BorrowerStage.payoutFailed => (
        orange,
        'My loan was not sent',
        'Not sent',
        shillings(loan?['amount_received']),
        'The transfer did not go through. Our team is on it.',
        null,
        'What happens next',
        () => push('/loans/${loan?['id']}/payout-help'),
      ),
      BorrowerStage.active => (
        green,
        'Left to repay',
        'Due ${shortDate(loan?['next_due_date'] ?? loan?['due_date'])}',
        shillings(loan?['balance']),
        total == null || balance == null
            ? 'Pay any amount, any time before your date'
            : 'Repaid ${shillings(total - balance)} of ${shillings(total).replaceFirst('UGX ', '')}',
        repaidShare,
        'Repay now',
        () => showRepaySheet(context, appState, loan!),
      ),
      BorrowerStage.overdue => (
        red,
        'Payment is late',
        '${loan?['days_overdue']} days late',
        shillings(loan?['amount_overdue'] ?? loan?['balance']),
        'Pay what you can now to keep your level.',
        null,
        'Pay now',
        () => showRepaySheet(context, appState, loan!),
      ),
    };
    return LayoutBuilder(
      builder: (context, box) => AnimatedContainer(
        duration: const Duration(milliseconds: 320),
        width: double.infinity,
        constraints: BoxConstraints(minHeight: box.maxWidth / Lw.cardRatio),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          gradient: bg,
          borderRadius: BorderRadius.circular(28),
        ),
        child: Stack(
          children: [
            Positioned(right: -80, top: -70, child: _circle(220, 0.10)),
            Positioned(right: -40, bottom: -60, child: _circle(160, 0.08)),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 20, 22, 20),
              child: Column(
                key: ValueKey('home-card-${status.stage.name}'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          label,
                          style: lwText(
                            14,
                            weight: FontWeight.w500,
                            color: Colors.white.withValues(alpha: 0.85),
                          ),
                        ),
                      ),
                      if (pill != null)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            pill,
                            style: lwText(
                              12,
                              weight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      big,
                      style: lwText(
                        36,
                        weight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    caption,
                    style: lwText(
                      13,
                      color: Colors.white.withValues(alpha: 0.85),
                    ),
                  ),
                  if (progress != null) ...[
                    const SizedBox(height: 10),
                    TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: progress),
                      duration: const Duration(milliseconds: 900),
                      curve: Curves.easeOutCubic,
                      builder: (_, v, _) => ClipRRect(
                        borderRadius: BorderRadius.circular(3),
                        child: LinearProgressIndicator(
                          value: v,
                          minHeight: 6,
                          backgroundColor: Colors.white.withValues(alpha: 0.25),
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                  if (action != null) ...[
                    const SizedBox(height: 18),
                    _CardButton(label: action, onTap: onAction),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _circle(double size, double opacity) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: Colors.white.withValues(alpha: opacity),
    ),
  );
}

class _CardButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  const _CardButton({required this.label, this.onTap});

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    borderRadius: BorderRadius.circular(25),
    child: InkWell(
      borderRadius: BorderRadius.circular(25),
      onTap: onTap,
      child: SizedBox(
        height: 50,
        width: double.infinity,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              label,
              style: lwText(16, weight: FontWeight.w700, color: Lw.greenDeep),
            ),
            const SizedBox(width: 8),
            const Icon(
              LucideIcons400.chevronRight,
              size: 18,
              color: Lw.greenDeep,
            ),
          ],
        ),
      ),
    ),
  );
}

/// A round shortcut under the card (Figma "Action / ..."), dark when it can be used.
class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final String note;
  final VoidCallback? onTap;
  final bool nudge;
  const _QuickAction({
    required this.icon,
    required this.label,
    required this.note,
    this.onTap,
    this.nudge = false,
  });

  @override
  Widget build(BuildContext context) {
    final on = onTap != null;
    return Semantics(
      button: true,
      enabled: on,
      label: '$label, $note',
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap,
        child: SizedBox(
          width: 80,
          child: Column(
            children: [
              Container(
                width: 62,
                height: 62,
                decoration: BoxDecoration(
                  color: on ? Lw.ink : Lw.disabled,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  icon,
                  size: 24,
                  color: on ? Colors.white : Lw.faint,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                style: lwText(
                  13,
                  weight: FontWeight.w600,
                  color: on ? Lw.ink : Lw.faint,
                ),
              ),
              Text(
                note,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: lwText(12, weight: FontWeight.w500, color: Lw.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ActivityLine extends StatelessWidget {
  final Activity item;
  final bool last;
  const _ActivityLine({required this.item, required this.last});

  @override
  Widget build(BuildContext context) {
    final (icon, tint, sign, amountColor) = switch (item.flow) {
      Flow.incoming => (LucideIcons400.arrowDown, Lw.blue, '+ ', Lw.green),
      Flow.outgoing => (LucideIcons400.arrowUp, Lw.ink, '− ', Lw.ink),
      Flow.none => (LucideIcons400.fileText, Lw.ink, '', Lw.ink),
    };
    return InkWell(
      onTap: () => context.push(item.route),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: BoxDecoration(
          border: last
              ? null
              : const Border(bottom: BorderSide(color: Lw.divider)),
        ),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: tint.withValues(alpha: 0.14),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 19, color: tint),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.title, style: lwText(15, weight: FontWeight.w600)),
                  Text(
                    '${shortDate(item.at)} · ${item.status}',
                    style: lwText(12, color: Lw.muted),
                  ),
                ],
              ),
            ),
            Text(
              '$sign${shillings(item.amount)}',
              style: lwText(15, weight: FontWeight.w700, color: amountColor),
            ),
          ],
        ),
      ),
    );
  }
}
