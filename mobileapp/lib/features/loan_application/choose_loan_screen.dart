import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/custom_button.dart';
import '../../providers/app_state.dart';

class ChooseLoanScreen extends StatefulWidget {
  final AppState appState;

  const ChooseLoanScreen({super.key, required this.appState});

  @override
  State<ChooseLoanScreen> createState() => _ChooseLoanScreenState();
}

class _ChooseLoanScreenState extends State<ChooseLoanScreen> {
  late double _amount;
  late int _tenor;
  final NumberFormat _currencyFormat = NumberFormat('#,##0', 'en_US');

  final List<double> _presetAmounts = [50000, 100000, 200000, 500000];
  final List<int> _tenorOptions = [1, 3, 6, 12];

  @override
  void initState() {
    super.initState();
    _amount = widget.appState.requestedAmount;
    _tenor = widget.appState.selectedTenorMonths;
  }

  void _onContinue() {
    widget.appState.setRequestedAmount(_amount);
    widget.appState.setSelectedTenorMonths(_tenor);
    context.push('/loan/approved-offer');
  }

  @override
  Widget build(BuildContext context) {
    final estimatedInterest = _amount * 0.15;
    final totalRepay = _amount + estimatedInterest;

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Top Navigation
              Row(
                children: const [
                  CustomBackButton(),
                  SizedBox(width: 14),
                  Text(
                    'Apply for a loan',
                    style: TextStyle(fontSize: 16, color: AppColors.darkHeader),
                  ),
                ],
              ),

              const SizedBox(height: 24),

              const Text(
                'Choose your amount',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                  color: AppColors.primary,
                ),
              ),
              const SizedBox(height: 8),

              const Text(
                'Your request is limited by your personal approved limit. This sample uses a UGX 500,000 limit.',
                style: TextStyle(
                  fontSize: 15,
                  color: AppColors.bodyGray,
                  height: 1.35,
                ),
              ),

              const SizedBox(height: 28),

              // Selected Amount Display
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 24),
                decoration: BoxDecoration(
                  color: AppColors.background,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.inputBorder),
                ),
                child: Column(
                  children: [
                    const Text(
                      'Requested Loan Amount',
                      style: TextStyle(fontSize: 13, color: AppColors.bodyGray),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'UGX ${_currencyFormat.format(_amount)}',
                      style: const TextStyle(
                        fontSize: 32,
                        fontWeight: FontWeight.bold,
                        color: AppColors.primary,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 16),

              // Slider
              SliderTheme(
                data: SliderTheme.of(context).copyWith(
                  activeTrackColor: AppColors.primary,
                  inactiveTrackColor: AppColors.inputBorder,
                  thumbColor: AppColors.primary,
                  overlayColor: AppColors.primary.withValues(alpha: 0.2),
                ),
                child: Slider(
                  value: _amount,
                  min: 50000,
                  max: 500000,
                  divisions: 9,
                  onChanged: (val) {
                    setState(() => _amount = val);
                  },
                ),
              ),

              // Preset Chips
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: _presetAmounts.map((preset) {
                  final isSelected = _amount == preset;
                  return InkWell(
                    onTap: () => setState(() => _amount = preset),
                    borderRadius: BorderRadius.circular(20),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: isSelected
                            ? AppColors.primaryLight
                            : Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: isSelected
                              ? AppColors.primary
                              : AppColors.inputBorder,
                        ),
                      ),
                      child: Text(
                        '${(preset / 1000).toInt()}k',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: isSelected
                              ? FontWeight.bold
                              : FontWeight.normal,
                          color: isSelected
                              ? AppColors.primary
                              : AppColors.bodyGray,
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),

              const SizedBox(height: 28),

              // Repayment Period Selector
              const Text(
                'Eligible repayment period',
                style: TextStyle(fontSize: 13, color: AppColors.darkText),
              ),
              const SizedBox(height: 8),

              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppColors.inputBorder),
                ),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<int>(
                    value: _tenor,
                    isExpanded: true,
                    icon: const Icon(
                      Icons.keyboard_arrow_down,
                      color: AppColors.bodyGray,
                    ),
                    items: _tenorOptions.map((months) {
                      return DropdownMenuItem<int>(
                        value: months,
                        child: Text(
                          '$months Month${months > 1 ? 's' : ''} repayment',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: AppColors.darkText,
                          ),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val != null) {
                        setState(() => _tenor = val);
                      }
                    },
                  ),
                ),
              ),

              const SizedBox(height: 24),

              // Cost summary card
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.backgroundLight,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  children: [
                    _buildCostRow(
                      'Principal',
                      'UGX ${_currencyFormat.format(_amount)}',
                    ),
                    const SizedBox(height: 8),
                    _buildCostRow('Approved Policy Rate', '15.0% flat'),
                    const SizedBox(height: 8),
                    _buildCostRow(
                      'Est. Interest & Fee',
                      'UGX ${_currencyFormat.format(estimatedInterest)}',
                    ),
                    const Divider(color: AppColors.divider, height: 16),
                    _buildCostRow(
                      'Total Repayable',
                      'UGX ${_currencyFormat.format(totalRepay)}',
                      isBold: true,
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 32),

              CustomButton(text: 'Continue', onPressed: _onContinue),

              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCostRow(String title, String value, {bool isBold = false}) {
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
          value,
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
