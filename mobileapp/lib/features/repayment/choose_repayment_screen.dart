import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class ChooseRepaymentScreen extends StatefulWidget {
  final AppState appState;

  const ChooseRepaymentScreen({super.key, required this.appState});

  @override
  State<ChooseRepaymentScreen> createState() => _ChooseRepaymentScreenState();
}

class _ChooseRepaymentScreenState extends State<ChooseRepaymentScreen> {
  int _selectedOption = 0; // 0: Next instalment, 1: Full balance, 2: Custom
  final TextEditingController _customAmountController = TextEditingController();

  @override
  void dispose() {
    _customAmountController.dispose();
    super.dispose();
  }

  void _onContinue() {
    final loan = widget.appState.activeLoan;
    final totalBalance = loan?.remainingBalance ?? 850000.0;
    final instalment = (totalBalance / (loan?.tenorMonths ?? 6)).clamp(
      10000.0,
      totalBalance,
    );

    double chosenAmount;
    if (_selectedOption == 0) {
      chosenAmount = instalment;
    } else if (_selectedOption == 1) {
      chosenAmount = totalBalance;
    } else {
      chosenAmount =
          double.tryParse(_customAmountController.text) ?? instalment;
    }

    context.push('/repay/method?amount=$chosenAmount');
  }

  @override
  Widget build(BuildContext context) {
    final loan = widget.appState.activeLoan;
    final currencyFormat = NumberFormat('#,##0', 'en_US');
    final totalBalance = loan?.remainingBalance ?? 850000.0;
    final instalment = (totalBalance / (loan?.tenorMonths ?? 6)).clamp(
      10000.0,
      totalBalance,
    );

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAF8),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                children: const [
                  CustomBackButton(),
                  SizedBox(width: 14),
                  Text(
                    'How much will you repay?',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 24),

              // Loan summary card (Dark)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: const Color(0xFF1A2E24),
                  borderRadius: BorderRadius.circular(16),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.12),
                      blurRadius: 8,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'FULL BALANCE · ILLUSTRATIVE',
                      style: TextStyle(
                        fontSize: 11,
                        color: Color(0xFF9DB8A5),
                        fontWeight: FontWeight.bold,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'UGX ${currencyFormat.format(totalBalance)}',
                      style: const TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 28),

              const Text(
                'SELECT REPAYMENT OPTION',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 0.8,
                  color: AppColors.mutedGray,
                ),
              ),
              const SizedBox(height: 14),

              // Option 0: Next instalment
              _buildOptionCard(
                index: 0,
                title: 'Next instalment',
                subtitle: 'Scheduled payment due on 15 Nov',
                amountText: 'UGX ${currencyFormat.format(instalment)}',
                icon: Icons.calendar_today_outlined,
              ),

              const SizedBox(height: 12),

              // Option 1: Full balance
              _buildOptionCard(
                index: 1,
                title: 'Full balance',
                subtitle: 'Pay off the entire loan and save on fees',
                amountText: 'UGX ${currencyFormat.format(totalBalance)}',
                icon: Icons.account_balance_wallet_outlined,
              ),

              const SizedBox(height: 12),

              // Option 2: Custom partial amount
              _buildOptionCard(
                index: 2,
                title: 'Custom amount',
                subtitle: 'Pay any custom partial amount',
                amountText: 'Enter amount',
                icon: Icons.edit_note_outlined,
              ),

              if (_selectedOption == 2) ...[
                const SizedBox(height: 16),
                TextField(
                  controller: _customAmountController,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Enter amount to repay (UGX)',
                    hintText: 'e.g. 50000',
                  ),
                ),
              ],

              const SizedBox(height: 32),

              CustomButton(text: 'Continue', onPressed: _onContinue),

              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOptionCard({
    required int index,
    required String title,
    required String subtitle,
    required String amountText,
    required IconData icon,
  }) {
    final isSelected = _selectedOption == index;

    return InkWell(
      onTap: () => setState(() => _selectedOption = index),
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFFEDFAF0) : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isSelected ? AppColors.primaryDark : AppColors.inputBorder,
            width: isSelected ? 2 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: isSelected
                    ? AppColors.primaryDark
                    : AppColors.backgroundLight,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                icon,
                color: isSelected ? Colors.white : AppColors.darkTextAlt,
                size: 22,
              ),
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
            Text(
              amountText,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.bold,
                color: isSelected
                    ? AppColors.primaryDark
                    : AppColors.darkTextAlt,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
