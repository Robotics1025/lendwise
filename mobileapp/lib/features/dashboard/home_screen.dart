import 'dart:async';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:go_router/go_router.dart';

import '../../data/push_messaging.dart';
import '../notifications/push_prompt.dart';
import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';
import 'borrower_status.dart';
import 'loan_widgets.dart';
import 'recent_activity.dart';

/// Where borrowing starts: account setup, or the credit-usage check once verified.
Future<void> startBorrowing(BuildContext context, AppState state) async {
  final router = GoRouter.of(context);
  if (state.currentUser.kycStatus != KycStatus.verified) {
    router.push('/kyc/documents');
    return;
  }
  // One loan at a time (ADR 0018): point to what is still open instead.
  final status = statusOf(state);
  final open = switch (status.stage) {
    BorrowerStage.active || BorrowerStage.overdue => (
      'Repay your current loan first',
      'You can borrow again as soon as this loan is repaid.',
      'Repay now',
      '/loans/${status.loan?['id']}/repay',
    ),
    BorrowerStage.moneyOnTheWay => (
      'Your loan is on the way',
      'You can borrow again after this loan is repaid.',
      'View loan',
      '/loans/${status.loan?['id']}',
    ),
    BorrowerStage.applicationInReview || BorrowerStage.offerReady => (
      'You already have an application',
      'Finish it first. You can apply again once it is decided or closed.',
      'View application',
      '/applications/${status.application?['id']}',
    ),
    _ => null,
  };
  if (open != null) {
    final (title, body, action, route) = open;
    final go = await showBlurSheet<bool>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(22, 18, 22, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CircleAvatar(
              radius: 28,
              backgroundColor: sheet.lw.brandMint.withValues(alpha: 0.16),
              child: Icon(
                LucideIcons400.hourglass,
                color: sheet.lw.brandGreenText,
                size: 26,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: sheet.lw.text,
                fontSize: 20,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              body,
              textAlign: TextAlign.center,
              style: TextStyle(color: sheet.lw.textMuted, fontSize: 15),
            ),
            const SizedBox(height: 20),
            PrimaryButton(
              label: action,
              onPressed: () => Navigator.of(sheet).pop(true),
            ),
          ],
        ),
      ),
    );
    if (go == true) router.push(route);
    return;
  }
  final confirmed = await showBlurSheet<bool>(
    context,
    builder: (_) => const _CreditUsageSheet(),
  );
  if (confirmed == true) router.push('/loan/choose-amount');
}

class _CreditUsageSheet extends StatefulWidget {
  const _CreditUsageSheet();

  @override
  State<_CreditUsageSheet> createState() => _CreditUsageSheetState();
}

class _CreditUsageSheetState extends State<_CreditUsageSheet> {
  bool _confirmed = false;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(22),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Credit Usage',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          'Confirm your loans will not be used for any illegal activity.',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 17,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 14),
        ListTile(
          contentPadding: EdgeInsets.zero,
          textColor: context.lw.text,
          leading: Icon(
            LucideIcons400.circleCheck,
            color: context.lw.brandGreenText,
          ),
          title: const Text('Yes, I confirm'),
          trailing: Icon(
            _confirmed ? LucideIcons400.circleDot : LucideIcons400.circle,
            color: context.lw.text,
          ),
          onTap: () => setState(() => _confirmed = true),
        ),
        const SizedBox(height: 14),
        PrimaryButton(
          label: 'Next',
          onPressed: _confirmed ? () => Navigator.of(context).pop(true) : null,
          disabledReason: 'Tap "Yes, I confirm" to continue.',
        ),
      ],
    ),
  );
}

class HomeScreen extends StatefulWidget {
  final AppState appState;
  const HomeScreen({super.key, required this.appState});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  String? _max;
  String? _limit;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadMax();
    _loadLimit();
    widget.appState.notifications.refresh();
    // Ask for notifications early: the ID check result is the first thing worth a push.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await Future<void>.delayed(const Duration(milliseconds: 900));
      // Only when this build has push (Firebase configured).
      if (mounted && widget.appState.push is! NoPushMessaging) {
        await maybeAskForPush(context, widget.appState);
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Staff may verify the ID or approve a loan while the app is in the background.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_refresh());
  }

  Future<void> _loadLimit() async {
    final state = widget.appState;
    if (state.currentUser.kycStatus != KycStatus.verified) return;
    await state.refreshDashboard();
    final limit = double.tryParse(state.borrowingLimit ?? '');
    if (limit == null || limit <= 0 || !mounted) return;
    final amount = shillings(limit.round());
    setState(() => _limit = amount);
    if (await state.firstOfferSeen || !mounted) return;
    await state.markFirstOfferSeen();
    if (mounted) unawaited(_showFirstOffer(amount));
  }

  Future<void> _showFirstOffer(String amount) => showBlurSheet<void>(
    context,
    builder: (sheet) => Padding(
      padding: const EdgeInsets.all(22),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const LendwiseMark(size: 64),
          const SizedBox(height: 20),
          Text(
            'Your first offer is',
            style: TextStyle(color: context.lw.text, fontSize: 19),
          ),
          const SizedBox(height: 6),
          Text(
            amount,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 36,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 22),
          PrimaryButton(
            label: 'GET IT NOW',
            accent: true,
            onPressed: () {
              Navigator.of(sheet).pop();
              startBorrowing(context, widget.appState);
            },
          ),
          const SizedBox(height: 18),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: context.lw.surfaceRaised,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Text(
              'Smart repaying tip: pay on time to help raise your limit. You can repay early at any time.',
              style: TextStyle(
                color: context.lw.text,
                fontSize: 15,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    ),
  );

  /// The most anyone can borrow: the top of the limit ladder, never above the biggest
  /// product. Only a nicety, so it is left out if neither can be read.
  Future<void> _loadMax() async {
    final api = widget.appState.api;
    double? ladderTop;
    double? productTop;
    try {
      final limit = await api.request('GET', '/v1/me/borrowing-limit') as Map;
      final tops = ((limit['levels'] as List?) ?? const []).map(
        (level) => double.tryParse('${(level as Map)['limit']}') ?? 0,
      );
      if (tops.isNotEmpty) ladderTop = tops.reduce((a, b) => a > b ? a : b);
    } catch (_) {}
    try {
      final products = await api.request('GET', '/v1/loan-products/published');
      final tops = (products as List).map(
        (product) => double.tryParse('${product['max_amount']}') ?? 0,
      );
      if (tops.isNotEmpty) productTop = tops.reduce((a, b) => a > b ? a : b);
    } catch (_) {}
    final top = switch ((ladderTop, productTop)) {
      (final double l, final double p) => l < p ? l : p,
      (final double l, null) => l,
      (null, final double p) => p,
      _ => null,
    };
    if (top != null && top > 0 && mounted) {
      setState(() => _max = shillings(top.round()));
    }
  }

  static const _reasons = [
    (
      PhosphorIconsDuotone.receipt,
      'Every shilling shown',
      'See the total to repay before you apply',
    ),
    (
      PhosphorIconsDuotone.deviceMobile,
      'Mobile Money',
      'Your loan goes to your MTN or Airtel number',
    ),
    (
      PhosphorIconsDuotone.shieldCheck,
      'Safe and private',
      'Your ID photos are stored encrypted',
    ),
  ];

  Widget _reason(int index) {
    final (icon, title, body) = _reasons[index];
    return Container(
      width: 290,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: context.isDark
            ? context.lw.surfaceRaised
            : context.lw.brandMint.withValues(alpha: 0.13),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Stack(
        children: [
          Positioned(
            top: -8,
            right: -8,
            child: CircleAvatar(
              radius: 32,
              backgroundColor: context.lw.brandMint,
              child: BrandIcon(icon, color: context.lw.brandNavy, size: 28),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 24, 56, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  body,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: context.lw.textMuted, fontSize: 15),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _bell() => ListenableBuilder(
    listenable: widget.appState.notifications,
    builder: (context, _) {
      final unread = widget.appState.notifications.unreadCount;
      return Semantics(
        button: true,
        label: unread == 0 ? 'Notifications' : 'Notifications, $unread unread',
        excludeSemantics: true,
        child: PressScale(
          child: IconButton(
            key: const ValueKey('notifications-bell'),
            onPressed: () => context.push('/notifications'),
            icon: Badge(
              isLabelVisible: unread > 0,
              backgroundColor: context.lw.danger,
              label: Text(unread > 99 ? '99+' : '$unread'),
              child: Icon(
                PhosphorIconsRegular.bell,
                color: context.lw.text,
                size: 28,
              ),
            ),
          ),
        ),
      );
    },
  );

  Widget _quickActions() => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final state = widget.appState;
      final active = state.loans
          .where((loan) => loan['status'] == 'active')
          .firstOrNull;
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          _QuickAction(
            icon: PhosphorIconsDuotone.handCoins,
            label: 'Borrow',
            onTap: () => startBorrowing(context, state),
          ),
          _QuickAction(
            icon: PhosphorIconsDuotone.arrowUpRight,
            label: 'Repay',
            onTap: active == null
                ? null
                : () => showRepaySheet(context, state, active),
          ),
          _QuickAction(
            icon: PhosphorIconsDuotone.wallet,
            label: 'My loans',
            onTap: () => context.push('/loans'),
          ),
          _QuickAction(
            icon: PhosphorIconsDuotone.trendUp,
            label: 'Grow limit',
            onTap: () => context.push('/credit/level'),
          ),
        ],
      );
    },
  );

  Future<void> _refresh() async {
    final state = widget.appState;
    // The ID status lives on the account, so read it first: a verified ID unlocks the rest.
    try {
      await state.refreshAccount();
    } catch (_) {}
    await _loadLimit();
    await Future.wait([
      if (state.currentUser.kycStatus == KycStatus.verified)
        state.refreshDashboard(),
      state.notifications.refresh(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final verified =
        widget.appState.currentUser.kycStatus == KycStatus.verified;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TabHeader(actions: [_bell()]),
        Expanded(
          child: RefreshIndicator(
            color: context.lwPrimary,
            onRefresh: _refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.symmetric(vertical: 18),
              children: [
                Appear(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: ListenableBuilder(
                      listenable: widget.appState,
                      builder: (context, _) => AnimatedSwitcher(
                        duration: const Duration(milliseconds: 260),
                        child: BorrowerStatusCard(
                          appState: widget.appState,
                          limit: _limit,
                          maxAmount: _max,
                        ),
                      ),
                    ),
                  ),
                ),
                if (verified) ...[
                  const SizedBox(height: 26),
                  Appear(
                    delay: 80,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      child: _quickActions(),
                    ),
                  ),
                ],
                const SizedBox(height: 34),
                if (verified)
                  Appear(
                    delay: 120,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      child: RecentActivityCard(appState: widget.appState),
                    ),
                  )
                else ...[
                  Appear(
                    delay: 120,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 22),
                      child: Text(
                        'WHY CHOOSE LENDWISE?',
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Appear(
                    delay: 200,
                    child: SizedBox(
                      height: 150,
                      child: ListView.separated(
                        padding: const EdgeInsets.symmetric(horizontal: 20),
                        scrollDirection: Axis.horizontal,
                        physics: const BouncingScrollPhysics(),
                        itemCount: _reasons.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 14),
                        itemBuilder: (_, index) => _reason(index),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// A round shortcut under the Home card. Greyed out when there is nothing to do.
class _QuickAction extends StatelessWidget {
  final DuoIcon icon;
  final String label;
  final VoidCallback? onTap;
  const _QuickAction({required this.icon, required this.label, this.onTap});

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      excludeSemantics: true,
      child: PressScale(
        child: GestureDetector(
          onTap: onTap,
          child: Opacity(
            opacity: enabled ? 1 : 0.4,
            child: SizedBox(
              width: 76,
              child: Column(
                children: [
                  Container(
                    width: 60,
                    height: 60,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: context.isDark
                          ? context.lw.surfaceRaised
                          : context.lw.surface,
                      shape: BoxShape.circle,
                      boxShadow: softShadow(context),
                    ),
                    child: BrandIcon(icon, size: 28),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    label,
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
