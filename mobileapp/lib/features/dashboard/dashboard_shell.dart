import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/lendwise_ui.dart';

class DashboardShell extends StatefulWidget {
  final StatefulNavigationShell navigationShell;
  const DashboardShell({super.key, required this.navigationShell});

  @override
  State<DashboardShell> createState() => _DashboardShellState();
}

class _DashboardShellState extends State<DashboardShell>
    with SingleTickerProviderStateMixin {
  static const _tabs = [
    (PhosphorIconsRegular.house, PhosphorIconsFill.house, 'Home'),
    (
      PhosphorIconsRegular.chatCircleText,
      PhosphorIconsFill.chatCircleText,
      'Help',
    ),
    (PhosphorIconsRegular.squaresFour, PhosphorIconsFill.squaresFour, 'Menu'),
    (PhosphorIconsRegular.userCircle, PhosphorIconsFill.userCircle, 'Profile'),
  ];

  late final _fade = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 220),
    value: 1,
  );

  @override
  void didUpdateWidget(DashboardShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.navigationShell.currentIndex !=
            oldWidget.navigationShell.currentIndex &&
        !MediaQuery.disableAnimationsOf(context)) {
      _fade.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _fade.dispose();
    super.dispose();
  }

  Widget _tab(int index) {
    final shell = widget.navigationShell;
    final selected = index == shell.currentIndex;
    final color = selected ? context.lw.brandGreenText : context.lw.text;
    final (outline, filled, label) = _tabs[index];
    return Expanded(
      child: Semantics(
        selected: selected,
        button: true,
        label: label,
        excludeSemantics: true,
        child: InkResponse(
          onTap: () => shell.goBranch(index, initialLocation: selected),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AnimatedScale(
                  scale: selected ? 1.12 : 1,
                  duration: const Duration(milliseconds: 180),
                  child: Icon(
                    selected ? filled : outline,
                    color: color,
                    size: 28,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  label,
                  style: TextStyle(
                    color: color,
                    fontSize: 14,
                    fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    body: FadeTransition(opacity: _fade, child: widget.navigationShell),
    bottomNavigationBar: DecoratedBox(
      decoration: BoxDecoration(
        color: context.lw.surface,
        border: Border(top: BorderSide(color: context.lw.surfaceRaised)),
      ),
      child: SafeArea(
        child: Row(children: [for (var i = 0; i < _tabs.length; i++) _tab(i)]),
      ),
    ),
  );
}
