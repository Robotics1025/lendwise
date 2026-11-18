import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../design/tokens.dart';

/// The frame every sign-in screen shares in Figma: a back arrow, a centred title in navy
/// (28 bold), a centred line under it, then the screen's own content.
class AuthScaffold extends StatelessWidget {
  final String title;
  final String subtitle;
  final List<Widget> children;
  final Widget? bottom;
  final VoidCallback? onBack;
  const AuthScaffold({
    super.key,
    required this.title,
    required this.subtitle,
    required this.children,
    this.bottom,
    this.onBack,
  });

  static const titleColor = Color(0xFF0B2440);

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Colors.white,
    body: Column(
      children: [
        Expanded(
          child: SafeArea(
            bottom: false,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: IconButton(
                    tooltip: 'Back',
                    iconSize: 28,
                    padding: const EdgeInsets.all(10),
                    style: IconButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onBack ?? () => Navigator.of(context).maybePop(),
                    icon: const Icon(
                      LucideIcons400.arrowLeft,
                      color: titleColor,
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  title,
                  textAlign: TextAlign.center,
                  style: lwText(
                    28,
                    weight: FontWeight.w700,
                    color: titleColor,
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  subtitle,
                  textAlign: TextAlign.center,
                  style: lwText(16, color: titleColor, height: 1.35),
                ),
                const SizedBox(height: 26),
                ...children,
              ],
            ),
          ),
        ),
        ?bottom,
      ],
    ),
  );
}
