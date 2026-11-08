import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class DisbursementProcessingScreen extends StatefulWidget {
  final AppState appState;

  const DisbursementProcessingScreen({super.key, required this.appState});

  @override
  State<DisbursementProcessingScreen> createState() =>
      _DisbursementProcessingScreenState();
}

class _DisbursementProcessingScreenState
    extends State<DisbursementProcessingScreen> {
  @override
  void initState() {
    super.initState();
    // Simulate payment provider webhook confirmation after 3.5 seconds
    Future.delayed(const Duration(milliseconds: 3500), () async {
      if (mounted) {
        await widget.appState.confirmDisbursement();
        if (mounted) {
          context.go('/loan/disbursement-confirmed');
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final currencyFormat = NumberFormat('#,##0', 'en_US');
    final amount = widget.appState.requestedAmount;

    return Scaffold(
      backgroundColor: const Color(0xFFF5F8F6),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(
            children: [
              // Header
              Row(
                children: [
                  CustomBackButton(
                    onPressed: () => context.go('/dashboard/home'),
                  ),
                  const SizedBox(width: 14),
                  const Text(
                    'Disbursement pending',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: AppColors.darkTextAlt,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 24),

              // Hero Status Card
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 24,
                ),
                decoration: BoxDecoration(
                  color: AppColors.primaryDark,
                  borderRadius: BorderRadius.circular(20),
                  boxShadow: [
                    BoxShadow(
                      color: const Color(0xFF142E24).withValues(alpha: 0.18),
                      blurRadius: 12,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: Column(
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.2),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.hourglass_top_rounded,
                        color: Colors.white,
                        size: 30,
                      ),
                    ),
                    const SizedBox(height: 12),

                    const Text(
                      'DISBURSEMENT STATUS',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.white70,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 4),

                    const Text(
                      'Processing',
                      style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 8),

                    const Text(
                      'Your approved loan is awaiting confirmation from the payment provider.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.white70,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Amount Pill
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 20,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.18),
                        borderRadius: BorderRadius.circular(32),
                      ),
                      child: Text(
                        'UGX ${currencyFormat.format(amount)}',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 28),

              // Status Timeline Card
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.inputBorder),
                ),
                child: Column(
                  children: [
                    _buildTimelineRow(
                      icon: Icons.check_circle,
                      iconColor: AppColors.primary,
                      title: 'Loan Approved',
                      subtitle: 'Passed policy limits and KYC verification',
                      isCompleted: true,
                    ),
                    _buildTimelineDivider(isCompleted: true),
                    _buildTimelineRow(
                      icon: Icons.check_circle,
                      iconColor: AppColors.primary,
                      title: 'Disbursement Initiated',
                      subtitle: 'Instruction dispatched to MTN Mobile Money',
                      isCompleted: true,
                    ),
                    _buildTimelineDivider(isCompleted: false),
                    _buildTimelineRow(
                      icon: Icons.sync,
                      iconColor: AppColors.primaryDark,
                      title: 'Provider Settlement Callback',
                      subtitle: 'Awaiting webhook verification from telecom',
                      isPulsing: true,
                    ),
                    _buildTimelineDivider(isCompleted: false),
                    _buildTimelineRow(
                      icon: Icons.radio_button_unchecked,
                      iconColor: AppColors.bodyGray,
                      title: 'Wallet Credit Confirmed',
                      subtitle: 'Funds delivered to borrower account',
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),

              // Rule Reminder Notice
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.primaryLight,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  children: const [
                    Icon(Icons.security, color: AppColors.primary, size: 18),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'In accordance with financial policy: A provider timeout is NOT a failed payout. Status reconciles automatically.',
                        style: TextStyle(
                          fontSize: 11,
                          color: Color(0xFF0E592B),
                          height: 1.35,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 28),

              CustomButton(
                text: 'Simulate Immediate Confirmation',
                onPressed: () async {
                  await widget.appState.confirmDisbursement();
                  if (context.mounted) {
                    context.go('/loan/disbursement-confirmed');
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

  Widget _buildTimelineRow({
    required IconData icon,
    required Color iconColor,
    required String title,
    required String subtitle,
    bool isCompleted = false,
    bool isPulsing = false,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: iconColor, size: 22),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 14,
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
      ],
    );
  }

  Widget _buildTimelineDivider({required bool isCompleted}) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(left: 10, top: 4, bottom: 4),
        width: 2,
        height: 24,
        color: isCompleted ? AppColors.primary : AppColors.inputBorder,
      ),
    );
  }
}
