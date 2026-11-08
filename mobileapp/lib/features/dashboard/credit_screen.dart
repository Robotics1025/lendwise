import 'package:flutter/material.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import 'home_screen.dart';

class CreditScreen extends StatelessWidget {
  final AppState appState;
  const CreditScreen({super.key, required this.appState});

  @override
  Widget build(BuildContext context) => SafeArea(
    child: ListView(
      children: [
        Container(
          color: context.lw.brandNavy,
          padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
          child: const Column(
            children: [
              Text(
                'Apply for credit',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 32,
                  fontWeight: FontWeight.w700,
                ),
              ),
              SizedBox(height: 10),
              Text(
                'Our team reviews every application',
                style: TextStyle(color: Colors.white, fontSize: 17),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Choose how much you need and for how long. You will see the full amount to repay before you apply, and the money goes to your Mobile Money number once it is approved.',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 17,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 18),
              Text(
                'Repay on or before the due date to help raise your limit.',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 17,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 32),
              PrimaryButton(
                label: 'Draw now',
                onPressed: () => startBorrowing(context, appState),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
