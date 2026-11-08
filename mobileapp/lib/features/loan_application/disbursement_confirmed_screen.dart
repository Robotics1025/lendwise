import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class DisbursementConfirmedScreen extends StatelessWidget {
  final AppState appState;

  const DisbursementConfirmedScreen({super.key, required this.appState});

  @override
  Widget build(BuildContext context) {
    final loan = appState.activeLoan;
    final currencyFormat = NumberFormat('#,##0', 'en_US');
    final amount = loan?.principalAmount ?? appState.requestedAmount;
    final txnId = loan?.disbursementTxnId ?? 'MTN-PAY-82910381';

    return Scaffold(
      backgroundColor: const Color(0xFFF7FBF8),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              // Header
              Row(
                children: [
                  CustomBackButton(
                    onPressed: () => context.go('/dashboard/home'),
                  ),
                  const SizedBox(width: 14),
                  const Text(
                    'Loan disbursed',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 36),

              // Success Icon Circle with Glow
              Container(
                width: 96,
                height: 96,
                decoration: BoxDecoration(
                  color: AppColors.primaryDark,
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primaryDark.withValues(alpha: 0.35),
                      blurRadius: 24,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: const Icon(
                  Icons.check_rounded,
                  color: Colors.white,
                  size: 52,
                ),
              ),

              const SizedBox(height: 20),

              // "Disbursement Confirmed" Badge
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFFEDFAF0),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: const [
                    Icon(
                      Icons.check_circle,
                      color: AppColors.primaryDark,
                      size: 14,
                    ),
                    SizedBox(width: 6),
                    Text(
                      'Disbursement Confirmed',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: AppColors.primaryDark,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 18),

              const Text(
                'Amount Disbursed',
                style: TextStyle(fontSize: 13, color: AppColors.mutedGray),
              ),
              const SizedBox(height: 4),

              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                children: [
                  const Text(
                    'UGX ',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                  Text(
                    currencyFormat.format(amount),
                    style: const TextStyle(
                      fontSize: 40,
                      fontWeight: FontWeight.w900,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 4),
              const Text(
                'Sent to verified wallet · Demo',
                style: TextStyle(fontSize: 12, color: AppColors.mutedGray),
              ),

              const SizedBox(height: 36),

              // Transfer Details Card
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.inputBorder),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.02),
                      blurRadius: 6,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: Column(
                  children: [
                    _buildReceiptRow('Payout Destination', 'MTN Mobile Money'),
                    const SizedBox(height: 12),
                    _buildReceiptRow(
                      'Destination Phone',
                      appState.destinationPhone,
                    ),
                    const SizedBox(height: 12),
                    _buildReceiptRow(
                      'Account Name',
                      appState.destinationAccountName,
                    ),
                    const SizedBox(height: 12),
                    _buildReceiptRow('Provider Txn ID', txnId),
                    const Divider(color: AppColors.divider, height: 24),
                    _buildReceiptRow(
                      'First Payment Due',
                      loan != null
                          ? DateFormat('dd MMM yyyy').format(loan.dueDate)
                          : 'In 30 days',
                      isBold: true,
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 36),

              CustomButton(
                text: 'View Active Loan',
                onPressed: () => context.go('/dashboard/home'),
              ),

              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildReceiptRow(String label, String value, {bool isBold = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: TextStyle(
            fontSize: 13,
            color: isBold ? AppColors.darkTextAlt : AppColors.bodyGray,
            fontWeight: isBold ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        Text(
          value,
          style: TextStyle(
            fontSize: 13,
            fontWeight: isBold ? FontWeight.bold : FontWeight.w600,
            color: AppColors.darkTextAlt,
          ),
        ),
      ],
    );
  }
}
