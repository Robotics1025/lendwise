import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';

class MenuScreen extends StatelessWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context) => SafeArea(
    child: ListView(
      padding: const EdgeInsets.all(22),
      children: [
        Center(
          child: Text(
            'Menu',
            style: TextStyle(color: context.lw.text, fontSize: 18),
          ),
        ),
        const SizedBox(height: 24),
        ListTile(
          contentPadding: EdgeInsets.zero,
          textColor: context.lw.text,
          iconColor: context.lw.text,
          leading: const Icon(Icons.receipt_long_outlined),
          title: const Text('My applications'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => context.go('/dashboard/menu/applications'),
        ),
      ],
    ),
  );
}
