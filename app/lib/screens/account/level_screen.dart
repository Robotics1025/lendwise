import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';
import '../home/floating_nav.dart';

/// The six borrowing levels.
const levelLimits = [100000, 200000, 400000, 700000, 1000000, 2000000];


/// CL1 "My level".
class MyLevelScreen extends StatelessWidget {
  const MyLevelScreen({
    super.key,
    required this.level,
    required this.progressToNext,
    required this.dueLabel,
    required this.onBack,
    required this.onRepay,
    this.avatar,
    this.initial = '',
    this.limits = levelLimits,
    this.isLoading = false,
    this.onBorrow,
  });

  /// Opens borrowing when there is no loan to repay.
  final VoidCallback? onBorrow;

  /// The limit of each level from the API (index 0 is Level 1).
  final List<int> limits;

  /// True when a live session is still waiting for level tiers from the API.
  final bool isLoading;

  /// 1–6.
  final int level;

  /// 0–1 progress towards the next level.
  final double progressToNext;

  /// "31 Jan"
  final String? dueLabel;
  final VoidCallback onBack;
  final VoidCallback onRepay;
  final ImageProvider? avatar;
  final String initial;

  int _limit(int n) =>
      limits.isEmpty ? 0 : limits[(n - 1).clamp(0, limits.length - 1)];

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink = context.c(0x211825);
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    final hasLevels = limits.isNotEmpty;
    final safeLevel = hasLevels
        ? level.clamp(1, limits.length)
        : (level < 1 ? 1 : level);
    final pct = (progressToNext * 100).round();
    final narrow = MediaQuery.sizeOf(context).width < 360;
    final starSize = narrow ? 30.0 : 37.0;
    final starIcon = narrow ? 17.0 : 21.0;
    final starPadH = narrow ? 12.0 : 24.0;
    Widget avatarCircle(double size) => CircleAvatar(
      radius: size / 2,
      backgroundColor: c.lavender,
      backgroundImage: avatar,
      child: avatar == null
              ? LwSvg('nav_account', width: size * 0.45, height: size * 0.45, color: c.inkPurple)
              : null,
    );
    Widget milestone(int n) {
      final unlocked = n < safeLevel;
      final current = n == safeLevel;
      return SizedBox(
        height: current ? 58 : 53,
        child: Row(
          children: [
            SizedBox(
              width: 42,
              child: Center(
                child: current
                    ? Container(
                        width: 36,
                        height: 36,
                        padding: const EdgeInsets.all(1.5),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: const Color(0xFFB274D3),
                            width: 1.5,
                          ),
                        ),
                        child: avatarCircle(30),
                      )
                    : Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          // A level already completed: a filled yellow star, like the top row.
                          color: unlocked ? LwColors.yellow : context.c(0xF1EDF2),
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: LwSvg(
                          unlocked ? 'lvl_star_on' : 'lvl_lock',
                          width: unlocked ? 15 : 16,
                          height: unlocked ? 15 : 16,
                        ),
                      ),
              ),
            ),
            const SizedBox(width: 7),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Level $n',
                    style: lwText(14, weight: FontWeight.w700, color: ink),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  'UGX ${ugx(_limit(n))}',
                  style: lwText(13, weight: FontWeight.w700, color: ink),
                ),
                if (current) ...[
                  const SizedBox(height: 8),
                  Text(
                    'You are here',
                    style: lwText(10, weight: FontWeight.w500, color: purple),
                  ),
                ] else if (n == safeLevel + 1 && (dueLabel != null || pct > 0)) ...[
                  const SizedBox(height: 4),
                  Text(
                    '$pct% to unlock',
                    style: lwText(12, weight: FontWeight.w500, color: purple),
                  ),
                ],
              ],
            ),
            const SizedBox(width: 17),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: LwColors.purple,
      extendBody: true,
      bottomNavigationBar: const FloatingNav(current: NavTab.account),
      body: Stack(
        children: [
          Positioned(
            left: 0,
            right: 0,
            top: MediaQuery.paddingOf(context).top + 206,
            bottom: 0,
            child: Container(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(62),
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: ListView(
              padding: EdgeInsets.fromLTRB(
                20,
                7,
                20,
                190 + MediaQuery.paddingOf(context).bottom,
              ),
              children: [
                SizedBox(
                  height: 72,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Align(
                        alignment: Alignment.topLeft,
                        child: Semantics(
                          button: true,
                          label: 'Back',
                          child: GestureDetector(
                            onTap: onBack,
                            child: const LwSvg(
                              'lvl_back',
                              width: 44,
                              height: 44,
                            ),
                          ),
                        ),
                      ),
                      Container(
                        width: 72,
                        height: 72,
                        padding: const EdgeInsets.all(5),
                        decoration: const BoxDecoration(
                          color: Color(0xFFF0E6F5),
                          shape: BoxShape.circle,
                        ),
                        child: avatarCircle(62),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 11),
                Text(
                  'My level',
                  textAlign: TextAlign.center,
                  style: lwText(
                    30,
                    weight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  hasLevels
                      ? 'Level $safeLevel of ${limits.length} · Borrow up to UGX ${ugx(_limit(safeLevel))}'
                      : isLoading
                          ? 'Loading your borrowing levels…'
                          : 'Borrowing levels',
                  textAlign: TextAlign.center,
                  style: lwText(
                    14,
                    weight: FontWeight.w500,
                    color: const Color(0xFFFFF1FF),
                  ),
                ),
                const SizedBox(height: 14),
                if (!hasLevels) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 28,
                    ),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(23),
                    ),
                    child: Column(
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: c.lavender,
                            shape: BoxShape.circle,
                          ),
                          alignment: Alignment.center,
                          child: isLoading
                              ? SizedBox(
                                  width: 22,
                                  height: 22,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.5,
                                    color: c.inkPurple,
                                  ),
                                )
                              : LwSvg(
                                  'level_star',
                                  width: 24,
                                  height: 24,
                                  color: c.inkPurple,
                                ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          isLoading
                              ? 'Borrowing levels are loading from LendWise…'
                              : 'Borrowing levels aren’t available yet.',
                          textAlign: TextAlign.center,
                          style: lwText(
                            16,
                            weight: FontWeight.w700,
                            color: ink,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          isLoading
                              ? 'Pulling the latest published limit tiers for your account.'
                              : 'Check back in a moment once LendWise publishes your level tiers.',
                          textAlign: TextAlign.center,
                          style: lwText(13, color: c.inkSoft, height: 1.4),
                        ),
                      ],
                    ),
                  ),
                ] else ...[
                  Container(
                    constraints: const BoxConstraints(minHeight: 74),
                    padding: EdgeInsets.symmetric(horizontal: starPadH, vertical: 18),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(23),
                    ),
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        Padding(
                          padding: EdgeInsets.symmetric(horizontal: starSize / 2 - 1.5),
                          child: Container(height: 2, color: context.c(0xE7DDE9)),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            for (var i = 1; i <= limits.length; i++)
                              TweenAnimationBuilder<double>(
                                tween: Tween(begin: 0, end: 1),
                                duration: Duration(milliseconds: 300 + i * 90),
                                curve: Curves.easeOutBack,
                                builder: (_, s, child) => Transform.scale(
                                  scale: 0.6 + 0.4 * s,
                                  child: child,
                                ),
                                child: Container(
                                  width: starSize,
                                  height: starSize,
                                  decoration: BoxDecoration(
                                    color: i <= safeLevel
                                        ? LwColors.yellow
                                        : context.c(0xF1EDF2),
                                    shape: BoxShape.circle,
                                  ),
                                  alignment: Alignment.center,
                                  child: LwSvg(
                                    i <= safeLevel ? 'lvl_star_on' : 'lvl_star_off',
                                    width: starIcon,
                                    height: starIcon,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Level timeline',
                    style: lwText(17, weight: FontWeight.w700, color: ink),
                  ),
                  const SizedBox(height: 18),
                  Stack(
                    children: [
                      Positioned(
                        left: 29 - 9,
                        top: 22,
                        bottom: 22,
                        child: Container(width: 2, color: context.c(0xE6DCE8)),
                      ),
                      Positioned(
                        left: 20,
                        top: 22,
                        child: Container(
                          width: 2,
                          height: 53.0 * (safeLevel - 1) + 7,
                          // The path already climbed, in the stars' yellow.
                          color: LwColors.yellow,
                        ),
                      ),
                      Column(
                        children: [for (var n = 1; n <= limits.length; n++) milestone(n)],
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
          // Pinned above the navigation bar, as in Figma CL1.
          if (hasLevels && safeLevel < limits.length)
            Positioned(
              left: 20,
              right: 20,
              bottom: MediaQuery.paddingOf(context).bottom + 84,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(17),
                  boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 12, offset: Offset(0, 4))],
                ),
                child: Container(
                    constraints: const BoxConstraints(minHeight: 49),
                    padding: const EdgeInsets.fromLTRB(13, 4, 7, 4),
                    decoration: BoxDecoration(
                      color: context.c(0xF3EFF4),
                      borderRadius: BorderRadius.circular(17),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Next level: UGX ${ugx(_limit(safeLevel + 1))}',
                                style: lwText(
                                  13,
                                  weight: FontWeight.w700,
                                  color: ink,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                dueLabel == null
                                    ? 'Borrow and repay on time to unlock'
                                    : 'Repay your loan by $dueLabel',
                                style: lwText(11, color: c.inkSoft),
                              ),
                            ],
                          ),
                        ),
                        if (dueLabel != null || onBorrow != null) ...[
                          const SizedBox(width: 8),
                          LwPressable(
                            onTap: dueLabel != null ? onRepay : onBorrow,
                            child: Container(
                              constraints: const BoxConstraints(
                                minWidth: 104,
                                minHeight: 35,
                              ),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: context.isDark
                                    ? const Color(0xFF9B50C9)
                                    : const Color(0xFF18151C),
                                borderRadius: BorderRadius.circular(18),
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                dueLabel != null ? 'Repay now' : 'Get money',
                                style: lwText(
                                  12,
                                  weight: FontWeight.w700,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
              ),
            ),
        ],
      ),
    );
  }
}
