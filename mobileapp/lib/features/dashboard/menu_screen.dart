import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';

class MenuScreen extends StatelessWidget {
  final AppState appState;
  const MenuScreen({super.key, required this.appState});

  Widget _setUp(BuildContext context) => ColoredBox(
    color: context.lw.surfaceRaised,
    child: SizedBox.expand(
      child: Padding(
        padding: const EdgeInsets.all(40),
        child: Appear(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                'Set up your account to enjoy LendWise',
                textAlign: TextAlign.center,
                style: TextStyle(color: context.lw.textMuted, fontSize: 18),
              ),
              const SizedBox(height: 20),
              PrimaryButton(
                label: 'Set up Account',
                onPressed: () => context.push('/kyc/documents'),
              ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _list(BuildContext context) => ListView(
    padding: const EdgeInsets.all(22),
    children: [
      ListTile(
        contentPadding: EdgeInsets.zero,
        textColor: context.lw.text,
        iconColor: context.lw.text,
        leading: const Icon(LucideIcons300.receiptText),
        title: const Text('My applications'),
        trailing: const Icon(LucideIcons300.chevronRight),
        onTap: () => context.go('/dashboard/menu/applications'),
      ),
    ],
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) => Column(
      children: [
        SafeArea(
          bottom: false,
          child: const Padding(
            padding: EdgeInsets.fromLTRB(22, 14, 22, 14),
            child: Align(
              alignment: Alignment.centerLeft,
              child: LendwiseMark(),
            ),
          ),
        ),
        Expanded(
          child: appState.currentUser.kycStatus == KycStatus.verified
              ? _list(context)
              : _setUp(context),
        ),
      ],
    ),
  );
}
