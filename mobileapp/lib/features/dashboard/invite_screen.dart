import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// The borrower's invite code: their phone number in local form.
/// Friends type it in "Have a referral code?" when they sign up.
String inviteCode(String international) {
  if (international.startsWith('+256') && international.length == 13) {
    return '0${international.substring(4)}';
  }
  return international.replaceAll(RegExp(r'[^0-9A-Za-z-]'), '');
}

String inviteMessage(String code) =>
    'I use LendWise for quick loans on my phone. '
    'Download the app and use my invite code $code when you sign up.';

class InviteScreen extends StatelessWidget {
  final AppState appState;
  const InviteScreen({super.key, required this.appState});

  static const _steps = [
    (LucideIcons300.userPlus, 'Step 1:', 'Invite your friends to LendWise.'),
    (
      LucideIcons300.smartphone,
      'Step 2:',
      'Your friend signs up and enters your invite code.',
    ),
    (
      LucideIcons300.gift,
      'Step 3:',
      'When your friend repays their first loan, you move closer to rewards. '
          'We will tell you as soon as rewards start.',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final code = inviteCode(appState.phoneNumber);
    const onDark = Colors.white;
    return AnnotatedRegion(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        body: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF0B3D2A), Color(0xFF0E7A43)],
            ),
          ),
          child: SafeArea(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: IconButton(
                    tooltip: 'Back',
                    icon: const Icon(LucideIcons300.arrowLeft, color: onDark),
                    iconSize: 28,
                    onPressed: () => context.pop(),
                  ),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(26, 8, 26, 16),
                    children: [
                      const Appear(
                        child: Text(
                          'Invite friends, grow together',
                          style: TextStyle(
                            color: onDark,
                            fontSize: 28,
                            fontWeight: FontWeight.w600,
                            height: 1.2,
                          ),
                        ),
                      ),
                      const SizedBox(height: 28),
                      for (final (i, step) in _steps.indexed) ...[
                        if (i > 0)
                          const Padding(
                            padding: EdgeInsets.symmetric(vertical: 6),
                            child: Icon(
                              LucideIcons300.chevronDown,
                              color: Color(0xFF8EE5B5),
                            ),
                          ),
                        Appear(
                          child: _Step(
                            icon: step.$1,
                            label: step.$2,
                            text: step.$3,
                          ),
                        ),
                      ],
                      const SizedBox(height: 30),
                      _CodeCard(code: code),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(22, 4, 22, 18),
                  child: PrimaryButton(
                    label: 'INVITE FRIENDS',
                    accent: true,
                    onPressed: () => SharePlus.instance.share(
                      ShareParams(text: inviteMessage(code)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Step extends StatelessWidget {
  final IconData icon;
  final String label;
  final String text;
  const _Step({required this.icon, required this.label, required this.text});

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Container(
        width: 64,
        height: 64,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: const Color(0xFF8EE5B5), width: 1.6),
        ),
        child: Icon(icon, color: const Color(0xFF8EE5B5), size: 30),
      ),
      const SizedBox(width: 18),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(color: Colors.white70, fontSize: 15),
            ),
            const SizedBox(height: 4),
            Text(
              text,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 17,
                fontWeight: FontWeight.w500,
                height: 1.35,
              ),
            ),
          ],
        ),
      ),
    ],
  );
}

class _CodeCard extends StatelessWidget {
  final String code;
  const _CodeCard({required this.code});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(20, 14, 8, 14),
    decoration: BoxDecoration(
      color: Colors.white.withValues(alpha: 0.12),
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: Colors.white24),
    ),
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Your invite code',
                style: TextStyle(color: Colors.white70, fontSize: 14),
              ),
              const SizedBox(height: 4),
              Text(
                code,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 22,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 1.5,
                ),
              ),
            ],
          ),
        ),
        TextButton.icon(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: code));
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Invite code copied')),
              );
            }
          },
          icon: const Icon(LucideIcons300.copy, color: Color(0xFF8EE5B5)),
          label: const Text(
            'Copy',
            style: TextStyle(color: Color(0xFF8EE5B5), fontSize: 16),
          ),
        ),
      ],
    ),
  );
}
