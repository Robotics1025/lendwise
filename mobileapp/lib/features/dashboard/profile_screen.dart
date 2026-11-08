import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

class ProfileScreen extends StatelessWidget {
  final AppState appState;
  const ProfileScreen({super.key, required this.appState});

  Widget _row(
    BuildContext context,
    IconData icon,
    String title,
    VoidCallback onTap,
  ) => ListTile(
    contentPadding: EdgeInsets.zero,
    textColor: context.lw.text,
    iconColor: context.lw.text,
    leading: Icon(icon),
    title: Text(title, style: const TextStyle(fontWeight: FontWeight.w500)),
    trailing: const Icon(Icons.chevron_right),
    onTap: onTap,
  );

  @override
  Widget build(BuildContext context) => SafeArea(
    child: ListView(
      padding: const EdgeInsets.all(22),
      children: [
        Center(
          child: Text(
            'Profile',
            style: TextStyle(color: context.lw.text, fontSize: 18),
          ),
        ),
        const SizedBox(height: 16),
        CircleAvatar(
          radius: 52,
          backgroundColor: context.lw.surfaceRaised,
          child: Icon(Icons.person, size: 64, color: context.lw.text),
        ),
        const SizedBox(height: 16),
        Center(
          child: Text(
            appState.phoneNumber,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 22,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const SizedBox(height: 32),
        Text('My account', style: TextStyle(color: context.lw.textMuted)),
        _row(
          context,
          Icons.badge_outlined,
          'Verify identity',
          () => context.push('/kyc/documents'),
        ),
        _row(context, Icons.logout, 'Log out', () async {
          await appState.signOut();
          if (context.mounted) context.go('/auth/login');
        }),
      ],
    ),
  );
}
