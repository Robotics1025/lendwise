import 'package:flutter/material.dart';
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
    ('Every shilling shown', 'See the total to repay before you apply'),
    ('Mobile Money', 'Your loan goes to your MTN or Airtel number'),
    ('Safe and private', 'Your ID photos are stored encrypted'),
  ];

  @override
  Widget build(BuildContext context) {
    final verified =
        widget.appState.currentUser.kycStatus == KycStatus.verified;
    final amount = _max == null ? '' : 'Up to $_max ';
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(22),
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: const LendwiseLogo(size: 30),
          ),
          const SizedBox(height: 24),
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: context.lw.surfaceRaised,
              borderRadius: BorderRadius.circular(20),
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
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: context.lwPrimary,
                      foregroundColor: context.lwOnPrimary,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 34,
                        vertical: 16,
                      ),
                    ),
                    onPressed: () => startBorrowing(context, widget.appState),
                    child: const Text('Start now'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 36),
          Text(
            'WHY CHOOSE LENDWISE?',
            style: TextStyle(
              color: context.lw.textMuted,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 160,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _reasons.length,
              separatorBuilder: (_, _) => const SizedBox(width: 14),
              itemBuilder: (context, index) => Container(
                width: 280,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: context.lw.surfaceRaised,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      _reasons[index].$1,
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
                      _reasons[index].$2,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: context.lw.textMuted),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
