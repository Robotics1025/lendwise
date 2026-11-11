import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import 'home_screen.dart';
import 'borrower_status.dart';
import 'loan_widgets.dart';

class CreditScreen extends StatefulWidget {
  final AppState appState;
  const CreditScreen({super.key, required this.appState});

  @override
  State<CreditScreen> createState() => _CreditScreenState();
}

class _CreditScreenState extends State<CreditScreen> {
  AppState get appState => widget.appState;

  @override
  void initState() {
    super.initState();
    appState.refreshLoans().catchError((_) {});
  }

  Widget _coin(BuildContext context, double size) => Container(
    width: size,
    height: size,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: context.lw.brandNavy2,
      border: Border.all(color: Colors.white, width: 3),
    ),
    child: Text(
      'L',
      style: TextStyle(
        color: Colors.white,
        fontSize: size * 0.52,
        fontWeight: FontWeight.w800,
      ),
    ),
  );

  Widget _body(BuildContext context, String text) => Padding(
    padding: const EdgeInsets.only(bottom: 18),
    child: Text(
      text,
      style: TextStyle(color: context.lw.text, fontSize: 17, height: 1.5),
    ),
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) => _page(context),
  );

  Widget _page(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: ColoredBox(
          color: context.lw.brandNavy2,
          child: SafeArea(
            bottom: false,
            child: SizedBox(
              height: 56,
              child: Stack(
                alignment: Alignment.center,
                children: const [
                  Positioned(
                    left: 22,
                    child: LendwiseMark(size: 30, color: Colors.white),
                  ),
                  Text(
                    'Credit',
                    style: TextStyle(color: Colors.white, fontSize: 18),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      Expanded(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            Container(
              height: 190,
              color: context.lw.brandNavy,
              child: Stack(
                clipBehavior: Clip.hardEdge,
                children: [
                  Positioned(
                    left: -26,
                    top: 66,
                    child: Appear(child: _coin(context, 76)),
                  ),
                  Positioned(
                    left: 62,
                    bottom: 12,
                    child: Appear(delay: 90, child: _coin(context, 38)),
                  ),
                  Positioned(
                    right: -22,
                    top: 44,
                    child: Appear(delay: 160, child: _coin(context, 66)),
                  ),
                  Positioned(
                    right: 34,
                    bottom: -22,
                    child: Appear(delay: 230, child: _coin(context, 70)),
                  ),
                  const Align(
                    alignment: Alignment(0, -0.45),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'Apply for credit',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 30,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        SizedBox(height: 8),
                        Text(
                          'Our team reviews every application',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (appState.currentLoan case final loan?)
              Appear(
                delay: 120,
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      OverdueBanner(loan: loan),
                      if ((loan['days_overdue'] as int? ?? 0) > 0)
                        const SizedBox(height: 14),
                      ActiveLoanCard(appState: appState, loan: loan),
                    ],
                  ),
                ),
              )
            else
              Appear(
                delay: 120,
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _body(
                        context,
                        'Choose how much you need and for how long. You will see the full amount to repay before you apply, and the money goes to your Mobile Money number once it is approved.',
                      ),
                      _body(
                        context,
                        'Repay on or before the due date to help raise your limit.',
                      ),
                      const SizedBox(height: 14),
                      PrimaryButton(
                        label: 'Draw now',
                        onPressed: () => startBorrowing(context, appState),
                      ),
                    ],
                  ),
                ),
              ),
            Appear(
              delay: 180,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(22, 0, 22, 22),
                child: Column(
                  children: [
                    _link(context, LucideIcons400.wallet, 'My loans', '/loans'),
                    _link(
                      context,
                      LucideIcons400.arrowLeftRight,
                      'Transactions',
                      '/transactions',
                    ),
                    _link(
                      context,
                      LucideIcons400.trendingUp,
                      'Get higher amounts',
                      '/credit/level',
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    ],
  );

  Widget _link(BuildContext context, IconData icon, String label, String to) =>
      ListTile(
        contentPadding: EdgeInsets.zero,
        leading: Icon(icon, color: context.lw.brandGreenText),
        title: Text(
          label,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 17,
            fontWeight: FontWeight.w600,
          ),
        ),
        trailing: Icon(
          LucideIcons400.chevronRight,
          color: context.lw.textMuted,
        ),
        onTap: () => context.push(to),
      );
}
