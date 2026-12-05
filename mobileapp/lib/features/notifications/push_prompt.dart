import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// Soon after the first sign-in, explains why notifications help, then asks the system once.
Future<void> maybeAskForPush(BuildContext context, AppState appState) async {
  if (await appState.pushPrompted || await appState.push.permitted) return;
  if (!context.mounted) return;
  await appState.markPushPrompted();
  if (!context.mounted) return;
  final allow = await showBlurSheet<bool>(
    context,
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(22, 26, 22, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: CircleAvatar(
              radius: 34,
              backgroundColor: sheet.lw.brandMint.withValues(alpha: 0.18),
              child: Icon(
                LucideIcons400.bellRing,
                color: sheet.lw.brandGreenText,
                size: 32,
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            'Stay in the loop',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: sheet.lw.text,
              fontSize: 22,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            'Turn on notifications to hear when your ID is checked, when we decide on your loan, when your money is sent, and a reminder before each payment is due. No spam.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: sheet.lw.textMuted,
              fontSize: 16,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 22),
          PrimaryButton(
            label: 'Turn on notifications',
            onPressed: () => Navigator.of(sheet).pop(true),
          ),
          TextButton(
            onPressed: () => Navigator.of(sheet).pop(false),
            child: Text(
              'Maybe later',
              style: TextStyle(color: sheet.lw.text, fontSize: 16),
            ),
          ),
        ],
      ),
    ),
  );
  if (allow != true) return;
  if (await appState.push.requestPermission()) {
    await appState.registerDevice();
  }
}
