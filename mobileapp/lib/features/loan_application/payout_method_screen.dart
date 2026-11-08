import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../data/models/loan_model.dart';
import '../../providers/app_state.dart';

class PayoutMethodScreen extends StatefulWidget {
  final AppState appState;

  const PayoutMethodScreen({super.key, required this.appState});

  @override
  State<PayoutMethodScreen> createState() => _PayoutMethodScreenState();
}

class _PayoutMethodScreenState extends State<PayoutMethodScreen> {
  late PayoutChannel _selectedChannel;

  @override
  void initState() {
    super.initState();
    _selectedChannel = widget.appState.selectedPayoutChannel;
  }

  void _onContinue() async {
    widget.appState.setSelectedPayoutChannel(_selectedChannel);
    await widget.appState.submitLoanApplication();
    if (mounted) {
      context.push('/loan/disbursement-processing');
    }
  }

  @override
  Widget build(BuildContext context) {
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
                'Where should we send the loan?',
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: AppColors.darkTextAlt,
                  height: 1.25,
                ),
              ),
              const SizedBox(height: 10),

              const Text(
                "Choose where you'd like to receive your loan once your offer is approved and accepted.",
                style: TextStyle(
                  fontSize: 14,
                  color: AppColors.mutedGray,
                  height: 1.35,
                ),
              ),

              const SizedBox(height: 28),

              const Text(
                'PAYOUT DESTINATIONS',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 0.8,
                  color: Color(0xFF9EADA6),
                ),
              ),
              const SizedBox(height: 16),

              // Option 1: MTN MoMo
              _buildPayoutOption(
                channel: PayoutChannel.mtnMoMo,
                title: 'MTN MoMo',
                subtitle: 'To your verified MTN wallet (+256 772 123456)',
                icon: Icons.account_balance_wallet,
                iconBg: const Color(0xFFE8F9EE),
                iconColor: AppColors.primaryDark,
              ),

              const SizedBox(height: 14),

              // Option 2: Airtel Money
              _buildPayoutOption(
                channel: PayoutChannel.airtelMoney,
                title: 'Airtel Money',
                subtitle: 'To your verified Airtel wallet (+256 752 987654)',
                icon: Icons.phone_android,
                iconBg: const Color(0xFFFFECEC),
                iconColor: AppColors.airtelRed,
              ),

              const SizedBox(height: 14),

              // Option 3: Bank Account
              _buildPayoutOption(
                channel: PayoutChannel.bankAccount,
                title: 'Bank Account',
                subtitle: 'Direct settlement to Stanbic Bank (•••• 4921)',
                icon: Icons.account_balance,
                iconBg: AppColors.backgroundLight,
                iconColor: AppColors.darkText,
              ),

              const SizedBox(height: 32),

              // Security notice
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: const [
                  Icon(Icons.lock_outline, size: 16, color: AppColors.primary),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Disbursement requires account name matching your verified national identity for fraud protection.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.mutedGray,
                        height: 1.35,
                      ),
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 32),

              CustomButton(
                text: 'Continue',
                isLoading: widget.appState.isLoading,
                onPressed: _onContinue,
              ),

              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPayoutOption({
    required PayoutChannel channel,
    required String title,
    required String subtitle,
    required IconData icon,
    required Color iconBg,
    required Color iconColor,
  }) {
    final isSelected = _selectedChannel == channel;

    return InkWell(
      onTap: () => setState(() => _selectedChannel = channel),
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isSelected ? AppColors.primaryDark : const Color(0xFFD9E8DE),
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
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: iconBg,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: iconColor, size: 24),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: AppColors.darkTextAlt,
                        ),
                      ),
                      if (isSelected) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFFE8F9EE),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: const Text(
                            'Selected',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: AppColors.primaryDark,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 4),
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
              size: 22,
            ),
          ],
        ),
      ),
    );
  }
}
