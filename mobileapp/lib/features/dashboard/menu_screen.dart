import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';
import 'home_screen.dart';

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
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: () => context.push('/invite'),
                icon: Icon(
                  LucideIcons300.userPlus,
                  color: context.lw.brandGreenText,
                ),
                label: Text(
                  'Invite friends',
                  style: TextStyle(
                    color: context.lw.brandGreenText,
                    fontSize: 16,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _heading(BuildContext context, String text) => Padding(
    padding: const EdgeInsets.only(top: 22, bottom: 12),
    child: Text(
      text,
      style: TextStyle(color: context.lw.textMuted, fontSize: 17),
    ),
  );

  Widget _tile(
    BuildContext context,
    IconData icon,
    String label,
    VoidCallback onTap,
  ) => SizedBox(
    width: 96,
    child: PressScale(
      child: InkWell(
        onTap: onTap,
        child: Column(
          children: [
            Container(
              width: 60,
              height: 60,
              decoration: BoxDecoration(
                color: context.isDark
                    ? context.lw.surfaceRaised
                    : context.lw.surface,
                borderRadius: BorderRadius.circular(16),
                boxShadow: softShadow(context),
              ),
              child: Icon(icon, color: context.lw.brandGreenText),
            ),
            const SizedBox(height: 8),
            Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(color: context.lw.text, fontSize: 14),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _verified(BuildContext context) => ListView(
    padding: const EdgeInsets.fromLTRB(22, 0, 22, 22),
    children: [
      _heading(context, 'Shortcuts'),
      Wrap(
        spacing: 8,
        children: [
          _tile(
            context,
            LucideIcons300.coins,
            'Credit',
            () => startBorrowing(context, appState),
          ),
          _tile(
            context,
            LucideIcons300.receiptText,
            'My applications',
            () => context.go('/dashboard/menu/applications'),
          ),
        ],
      ),
      Divider(height: 36, color: context.lw.surfaceRaised),
      _heading(context, 'Get higher amounts'),
      Wrap(
        spacing: 8,
        children: [
          _tile(
            context,
            LucideIcons300.fileText,
            'My Documents',
            () => context.push('/kyc/documents'),
          ),
        ],
      ),
      Divider(height: 36, color: context.lw.surfaceRaised),
      _heading(context, 'LendWise & You'),
      Wrap(
        spacing: 8,
        children: [
          _tile(
            context,
            LucideIcons300.messageCircleQuestion,
            'Help',
            () => context.push('/profile/help'),
          ),
          _tile(
            context,
            LucideIcons300.userPlus,
            'Invite friends',
            () => context.push('/invite'),
          ),
        ],
      ),
    ],
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appState,
    builder: (context, _) => Column(
      children: [
        const SafeArea(
          bottom: false,
          child: Padding(
            padding: EdgeInsets.fromLTRB(22, 14, 22, 14),
            child: Align(
              alignment: Alignment.centerLeft,
              child: LendwiseMark(),
            ),
          ),
        ),
        Expanded(
          child: appState.currentUser.kycStatus == KycStatus.verified
              ? _verified(context)
              : _setUp(context),
        ),
      ],
    ),
  );
}
