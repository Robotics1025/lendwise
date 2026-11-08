import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class RepaymentSuccessScreen extends StatelessWidget {
  final AppState appState;
  final double amount;

  const RepaymentSuccessScreen({
    super.key,
    required this.appState,
    required this.amount,
  });

  @override
  Widget build(BuildContext context) {
    final loan = appState.activeLoan;
    final currencyFormat = NumberFormat('#,##0', 'en_US');
    final remaining = loan?.remainingBalance ?? 0.0;

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
          child: Column(
            children: [
              const Spacer(),

              // Success Circle
              Container(
                width: 96,
                height: 96,
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primary.withValues(alpha: 0.3),
                      blurRadius: 20,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: const Icon(
                  Icons.check_rounded,
                  color: Colors.white,
                  size: 56,
                ),
              ),

              const SizedBox(height: 24),

              const Text(
                'Payment successful',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                  color: AppColors.darkText,
                ),
              ),
              const SizedBox(height: 10),

              const Text(
                'Your repayment has been received. Your available credit limit has been increased.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 14,
                  color: AppColors.bodyGray,
                  height: 1.35,
                ),
              ),

              const SizedBox(height: 36),

              // Receipt Box
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: AppColors.backgroundLight,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.inputBorder),
                ),
                child: Column(
                  children: [
                    _buildRow(
                      'Amount Repaid',
                      'UGX ${currencyFormat.format(amount)}',
                      isBold: true,
                    ),
                    const SizedBox(height: 12),
                    _buildRow(
                      'Remaining Balance',
                      remaining <= 0
                          ? 'UGX 0 (Fully settled)'
                          : 'UGX ${currencyFormat.format(remaining)}',
                    ),
                    const SizedBox(height: 12),
                    _buildRow(
                      'Reference Number',
                      loan?.referenceNumber ?? 'AE1223LI',
                    ),
                    const SizedBox(height: 12),
                    _buildRow(
                      'Date & Time',
                      DateFormat('dd MMM yyyy, HH:mm').format(DateTime.now()),
                    ),
                  ],
                ),
              ),

              const Spacer(),

              CustomButton(
                text: 'Back to Home',
                onPressed: () => context.go('/dashboard/home'),
              ),
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildRow(String title, String val, {bool isBold = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: TextStyle(
            fontSize: 13,
            color: isBold ? AppColors.darkText : AppColors.bodyGray,
            fontWeight: isBold ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        Text(
          val,
          style: TextStyle(
            fontSize: 13,
            fontWeight: isBold ? FontWeight.bold : FontWeight.w600,
            color: isBold ? AppColors.primary : AppColors.darkText,
          ),
        ),
      ],
    );
  }
}
