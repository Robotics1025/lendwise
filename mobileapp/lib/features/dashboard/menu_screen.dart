import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/brand_icons.dart';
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
                onPressed: () => context.push('/profile/help'),
                icon: Icon(
                  LucideIcons400.messageCircleQuestion,
                  color: context.lw.brandGreenText,
                ),
                label: Text(
                  'Help',
                  style: TextStyle(
                    color: context.lw.brandGreenText,
                    fontSize: 16,
                  ),
                ),
              ),
              TextButton.icon(
                onPressed: () => context.push('/invite'),
                icon: Icon(
                  LucideIcons400.userPlus,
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
      style: TextStyle(
        color: context.lw.textMuted,
        fontSize: 18,
        fontWeight: FontWeight.w500,
      ),
    ),
  );

  Widget _tile(
    BuildContext context,
    DuoIcon icon,
    String label,
    VoidCallback onTap, {
    IconTone tone = IconTone.green,
  }) => SizedBox(
    width: 98,
    child: PressScale(
      child: Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(
              children: [
                IconTile(icon, tone: tone, size: 76),
                const SizedBox(height: 10),
                Text(
                  label,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    height: 1.2,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  Widget _section(BuildContext context, String title, List<Widget> tiles) =>
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _heading(context, title),
          Wrap(spacing: 10, runSpacing: 18, children: tiles),
          Divider(height: 36, color: context.lw.surfaceRaised),
        ],
      );

  Widget _verified(BuildContext context) => ListView(
    padding: const EdgeInsets.fromLTRB(22, 0, 22, 22),
    children: [
      _section(context, 'Shortcuts', [
        _tile(
          context,
          PhosphorIconsDuotone.handCoins,
          'Credit',
          () => startBorrowing(context, appState),
        ),
        _tile(
          context,
          PhosphorIconsDuotone.wallet,
          'My loans',
          () => context.push('/loans'),
        ),
        _tile(
          context,
          PhosphorIconsDuotone.arrowsLeftRight,
          'Transactions',
          () => context.push('/transactions'),
        ),
        _tile(
          context,
          PhosphorIconsDuotone.fileText,
          'My applications',
          () => context.go('/dashboard/menu/applications'),
        ),
      ]),
      _section(context, 'Get higher amounts', [
        _tile(
          context,
          PhosphorIconsDuotone.trendUp,
          'Credit level',
          () => context.push('/credit/level'),
          tone: IconTone.teal,
        ),
        _tile(
          context,
          PhosphorIconsDuotone.identificationCard,
          'My documents',
          () => context.push('/kyc/documents'),
          tone: IconTone.teal,
        ),
      ]),
      _section(context, 'LendWise & You', [
        _tile(
          context,
          PhosphorIconsDuotone.bell,
          'Notifications',
          () => context.push('/notifications'),
          tone: IconTone.navy,
        ),
        _tile(
          context,
          PhosphorIconsDuotone.userPlus,
          'Invite friends',
          () => context.push('/invite'),
          tone: IconTone.navy,
        ),
        _tile(
          context,
          PhosphorIconsDuotone.chatCircleText,
          'Help',
          () => context.push('/profile/help'),
          tone: IconTone.navy,
        ),
        _tile(
          context,
          PhosphorIconsDuotone.scales,
          'Legal',
          () => context.push('/legal'),
          tone: IconTone.navy,
        ),
      ]),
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
