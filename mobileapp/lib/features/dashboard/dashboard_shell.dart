import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';

class DashboardShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const DashboardShell({super.key, required this.navigationShell});

  static const _tabs = [
    (Icons.home_outlined, 'Home'),
    (Icons.account_balance_wallet_outlined, 'Credit'),
    (Icons.grid_view, 'Menu'),
    (Icons.account_circle_outlined, 'Profile'),
  ];

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    body: navigationShell,
    bottomNavigationBar: NavigationBar(
      backgroundColor: context.lw.surface,
      indicatorColor: context.lw.brandMint.withValues(alpha: 0.25),
      selectedIndex: navigationShell.currentIndex,
      onDestinationSelected: (index) => navigationShell.goBranch(
        index,
        initialLocation: index == navigationShell.currentIndex,
      ),
      destinations: [
        for (final (icon, label) in _tabs)
          NavigationDestination(
            icon: Icon(icon, color: context.lw.text),
            label: label,
          ),
      ],
    ),
  );
}
