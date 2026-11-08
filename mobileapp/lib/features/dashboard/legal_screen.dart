import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/lendwise_ui.dart';

/// A place for a legal document. The approved text has not been supplied yet.
class LegalScreen extends StatelessWidget {
  final String title;
  const LegalScreen({super.key, required this.title});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      leading: IconButton(
        tooltip: 'Back',
        icon: Icon(LucideIcons300.arrowLeft, color: context.lw.text),
        onPressed: () => context.pop(),
      ),
    ),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          title,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 30,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 18),
        Text(
          'This document is being finalised and will be published here before lending starts.',
          style: TextStyle(
            color: context.lw.textMuted,
            fontSize: 17,
            height: 1.5,
          ),
        ),
      ],
    ),
  );
}
