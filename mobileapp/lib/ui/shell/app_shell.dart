import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../design/components.dart';
import '../design/tokens.dart';

/// The four tabs (Home, Loans, Help, Account) under the Figma floating navigation bar.
/// The bar floats over the page, so each tab page leaves room at its bottom.
class AppShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const AppShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Lw.background,
    extendBody: true,
    body: navigationShell,
    bottomNavigationBar: SafeArea(
      minimum: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: LwFloatingNav(
          index: navigationShell.currentIndex,
          onTap: (i) => navigationShell.goBranch(
            i,
            initialLocation: i == navigationShell.currentIndex,
          ),
        ),
      ),
    ),
  );
}
