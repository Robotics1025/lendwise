import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';

/// Where the next step of borrowing starts: account setup, or a loan once verified.
void startBorrowing(BuildContext context, AppState state) => context.push(
  state.currentUser.kycStatus == KycStatus.verified
      ? '/loan/choose-amount'
      : '/kyc/documents',
);

class HomeScreen extends StatefulWidget {
  final AppState appState;
  const HomeScreen({super.key, required this.appState});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  String? _max;

  @override
  void initState() {
    super.initState();
    _loadMax();
  }

  /// The headline is only a nicety, so it is left out if the products can't be read.
  Future<void> _loadMax() async {
    try {
      final data = await widget.appState.api.request(
        'GET',
        '/v1/loan-products/published',
      );
      final highest = (data as List)
          .map((product) => double.parse('${product['max_amount']}'))
          .reduce((a, b) => a > b ? a : b);
      if (mounted) setState(() => _max = shillings(highest.round()));
    } catch (_) {}
  }

  static const _reasons = [
    (
      LucideIcons300.receiptText,
      'Every shilling shown',
      'See the total to repay before you apply',
    ),
    (
      LucideIcons300.smartphone,
      'Mobile Money',
      'Your loan goes to your MTN or Airtel number',
    ),
    (
      LucideIcons300.lockKeyhole,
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
              child: Icon(icon, color: context.lw.brandNavy, size: 26),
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

  @override
  Widget build(BuildContext context) {
    final verified =
        widget.appState.currentUser.kycStatus == KycStatus.verified;
    final amount = _max == null ? '' : 'Up to $_max ';
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.symmetric(vertical: 22),
        children: [
          const Padding(
            padding: EdgeInsets.symmetric(horizontal: 22),
            child: Align(
              alignment: Alignment.centerLeft,
              child: LendwiseMark(),
            ),
          ),
          const SizedBox(height: 26),
          Appear(
            child: Container(
              margin: const EdgeInsets.symmetric(horizontal: 18),
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: context.isDark
                    ? context.lw.surfaceRaised
                    : context.lw.surface,
                borderRadius: BorderRadius.circular(22),
                boxShadow: softShadow(context),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Borrow money fast!',
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 28,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    verified
                        ? '${amount}subject to your limit.'
                        : '${amount}after you complete your account setup!',
                    style: TextStyle(color: context.lw.textMuted, fontSize: 17),
                  ),
                  const SizedBox(height: 24),
                  Align(
                    alignment: Alignment.centerRight,
                    child: PressScale(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: context.lwPrimary,
                          foregroundColor: context.lwOnPrimary,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 34,
                            vertical: 16,
                          ),
                          textStyle: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        onPressed: () =>
                            startBorrowing(context, widget.appState),
                        child: const Text('Start now'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 40),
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
                padding: const EdgeInsets.symmetric(horizontal: 18),
                scrollDirection: Axis.horizontal,
                physics: const BouncingScrollPhysics(),
                itemCount: _reasons.length,
                separatorBuilder: (_, _) => const SizedBox(width: 14),
                itemBuilder: (_, index) => _reason(index),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
