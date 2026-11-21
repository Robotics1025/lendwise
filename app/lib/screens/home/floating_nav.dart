import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

enum NavTab { home, loans, help, account }

/// "App/Nav" from the Figma components: a 66 px black pill floating 16 px
/// from the sides. The open tab is a white pill with its label; the others
/// are 48 px dark circles.
class FloatingNav extends StatelessWidget {
  const FloatingNav({super.key, required this.current});

  final NavTab current;

  static const _routes = {
    NavTab.home: '/home',
    NavTab.loans: '/loans',
    NavTab.help: '/help',
    NavTab.account: '/account',
  };

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Container(
      color: c.page,
      padding: EdgeInsets.fromLTRB(16, 8, 16, 8 + bottom),
      child: Container(
        height: 66,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: const Color(0xFF141217),
          borderRadius: BorderRadius.circular(33),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            for (final tab in NavTab.values)
              _Tab(
                tab: tab,
                active: tab == current,
                onTap: tab == current
                    ? null
                    : () {
                        final route = _routes[tab]!;
                        if (GoRouter.of(context).configuration
                            .findMatch(Uri.parse(route))
                            .isNotEmpty) {
                          context.go(route);
                        }
                      },
              ),
          ],
        ),
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({required this.tab, required this.active, required this.onTap});

  final NavTab tab;
  final bool active;
  final VoidCallback? onTap;

  static const _labels = {
    NavTab.home: 'Home',
    NavTab.loans: 'Loans',
    NavTab.help: 'Help',
    NavTab.account: 'Account',
  };

  @override
  Widget build(BuildContext context) {
    final icon = 'nav_${tab.name}';
    return Semantics(
      button: true,
      selected: active,
      label: _labels[tab],
      child: LwPressable(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOutCubic,
          height: 48,
          padding: EdgeInsets.symmetric(horizontal: active ? 16 : 14),
          decoration: BoxDecoration(
            color: active ? Colors.white : const Color(0xFF2D2931),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              LwSvg(
                tab == NavTab.home ? 'nav_home_active' : icon,
                width: 22,
                height: 22,
                color: active
                    ? const Color(0xFF17131A)
                    : const Color(0xFFDDD7E0),
              ),
              if (active) ...[
                const SizedBox(width: 8),
                Text(
                  _labels[tab]!,
                  style: lwText(
                    15,
                    weight: FontWeight.w700,
                    color: const Color(0xFF17131A),
                    height: 1.3,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
