import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class RepaymentMethodScreen extends StatefulWidget {
  final AppState appState;
  final double amount;

  const RepaymentMethodScreen({
    super.key,
    required this.appState,
    required this.amount,
  });

  @override
  State<RepaymentMethodScreen> createState() => _RepaymentMethodScreenState();
}

class _RepaymentMethodScreenState extends State<RepaymentMethodScreen> {
  int _selectedMethod = 0; // 0: MTN, 1: Airtel, 2: Card

  void _onPay() {
    context.push('/repay/processing?amount=${widget.amount}');
  }

  @override
  Widget build(BuildContext context) {
    final currencyFormat = NumberFormat('#,##0', 'en_US');

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const CustomBackButton(),
              const SizedBox(height: 24),

              const Text(
                'Select Payment Method',
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: AppColors.darkTextAlt,
                ),
              ),
              const SizedBox(height: 8),

              Text(
                'Repaying UGX ${currencyFormat.format(widget.amount)}',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppColors.primary,
                ),
              ),

              const SizedBox(height: 28),

              _buildPaymentChannel(
                index: 0,
                title: 'MTN Mobile Money',
                subtitle: '+256 772 123456 · Instant STK Push',
                icon: Icons.account_balance_wallet,
                color: AppColors.primaryDark,
              ),

              const SizedBox(height: 14),

              _buildPaymentChannel(
                index: 1,
                title: 'Airtel Money',
                subtitle: '+256 752 987654 · Instant STK Push',
                icon: Icons.phone_android,
                color: AppColors.airtelRed,
              ),

              const SizedBox(height: 14),

              _buildPaymentChannel(
                index: 2,
                title: 'Debit Card',
                subtitle: 'Visa / Mastercard ending in 4921',
                icon: Icons.credit_card,
                color: AppColors.darkText,
              ),

              const SizedBox(height: 28),

              // MoMo Instructions Banner
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFFEDFAF0),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFD4E8D9)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    Icon(
                      Icons.info_outline,
                      color: AppColors.primaryDark,
                      size: 20,
                    ),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'A PIN prompt will appear automatically on your phone to complete this payment.',
                        style: TextStyle(
                          fontSize: 13,
                          color: Color(0xFF1A2E24),
                          height: 1.35,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 36),

              CustomButton(
                text: 'Pay UGX ${currencyFormat.format(widget.amount)}',
                onPressed: _onPay,
              ),

              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPaymentChannel({
    required int index,
    required String title,
    required String subtitle,
    required IconData icon,
    required Color color,
  }) {
    final isSelected = _selectedMethod == index;

    return InkWell(
      onTap: () => setState(() => _selectedMethod = index),
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isSelected ? AppColors.primaryDark : AppColors.inputBorder,
            width: isSelected ? 1.5 : 1,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    blurRadius: 8,
                    offset: const Offset(0, 4),
                  ),
                ]
              : null,
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: isSelected
                    ? const Color(0xFFEDFAF0)
                    : AppColors.backgroundLight,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: color, size: 22),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.mutedGray,
                    ),
                  ),
                ],
              ),
            ),
            Icon(
              isSelected ? Icons.radio_button_checked : Icons.radio_button_off,
              color: isSelected ? AppColors.primaryDark : AppColors.bodyGray,
              size: 20,
            ),
          ],
        ),
      ),
    );
  }
}
