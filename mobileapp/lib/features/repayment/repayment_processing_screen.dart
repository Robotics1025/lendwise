import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class RepaymentProcessingScreen extends StatefulWidget {
  final AppState appState;
  final double amount;

  const RepaymentProcessingScreen({
    super.key,
    required this.appState,
    required this.amount,
  });

  @override
  State<RepaymentProcessingScreen> createState() =>
      _RepaymentProcessingScreenState();
}

class _RepaymentProcessingScreenState extends State<RepaymentProcessingScreen> {
  @override
  void initState() {
    super.initState();
    Future.delayed(const Duration(milliseconds: 3000), () async {
      if (mounted) {
        await widget.appState.makeRepayment(widget.amount);
        if (mounted) {
          context.go('/repay/success?amount=${widget.amount}');
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final currencyFormat = NumberFormat('#,##0', 'en_US');

    return Scaffold(
      backgroundColor: const Color(0xFFF7FAF8),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Spacer(),

              // Circular indicator
              Container(
                width: 80,
                height: 80,
                decoration: BoxDecoration(
                  color: AppColors.primaryLight,
                  shape: BoxShape.circle,
                ),
                child: const Center(
                  child: CircularProgressIndicator(
                    strokeWidth: 3,
                    valueColor: AlwaysStoppedAnimation<Color>(
                      AppColors.primary,
                    ),
                  ),
                ),
              ),

              const SizedBox(height: 28),

              const Text(
                'Awaiting PIN Prompt...',
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: AppColors.darkTextAlt,
                ),
              ),
              const SizedBox(height: 10),

              Text(
                'Please check your mobile phone and enter your Mobile Money PIN to approve payment of UGX ${currencyFormat.format(widget.amount)}.',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.mutedGray,
                  height: 1.4,
                ),
              ),

              const Spacer(),

              CustomButton(
                text: 'Simulate Payment Approved',
                onPressed: () async {
                  await widget.appState.makeRepayment(widget.amount);
                  if (context.mounted) {
                    context.go('/repay/success?amount=${widget.amount}');
                  }
                },
              ),
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }
}
