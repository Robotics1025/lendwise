import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';
import '../home/floating_nav.dart';

/// The six borrowing levels.
const levelLimits = [100000, 200000, 400000, 700000, 1000000, 2000000];
const _levelRules = [
  'ID verified',
  'First loan repaid on time',
  'Current borrowing limit',
  'Repay by {due} to unlock',
  'One more on-time loan after Level 4',
  'Two more on-time loans after Level 4',
];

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
  });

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

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink = context.c(0x211825);
    final soft = context.c(0x554B5E);
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    final pct = (progressToNext * 100).round();
    Widget avatarCircle(double size) => CircleAvatar(
      radius: size / 2,
      backgroundColor: c.lavender,
      backgroundImage: avatar,
      child: avatar == null
          ? Text(
              initial,
              style: lwText(
                size * 0.4,
                weight: FontWeight.w700,
                color: c.inkPurple,
              ),
            )
          : null,
    );
    Widget milestone(int n) {
      final unlocked = n < level;
      final current = n == level;
      final rule = _levelRules[n - 1].replaceAll(
        '{due}',
        dueLabel ?? 'your due date',
      );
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
                          color: unlocked
                              ? context.c(0xF2E5F6)
                              : context.c(0xF1EDF2),
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: LwSvg(
                          unlocked ? 'lvl_check' : 'lvl_lock',
                          width: 16,
                          height: 16,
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
                  const SizedBox(height: 6),
                  Text(rule, style: lwText(12, color: soft)),
                ],
              ),
            ),
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  'UGX ${ugx(levelLimits[n - 1])}',
                  style: lwText(13, weight: FontWeight.w700, color: ink),
                ),
                if (current) ...[
                  const SizedBox(height: 8),
                  Text(
                    'You are here',
                    style: lwText(10, weight: FontWeight.w500, color: purple),
                  ),
                ] else if (n == level + 1) ...[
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
                120 + MediaQuery.paddingOf(context).bottom,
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
                  'Level $level of 6 · Borrow up to UGX ${ugx(levelLimits[level - 1])}',
                  textAlign: TextAlign.center,
                  style: lwText(
                    14,
                    weight: FontWeight.w500,
                    color: const Color(0xFFFFF1FF),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  height: 74,
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(23),
                  ),
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 17),
                        child: Container(height: 2, color: context.c(0xE7DDE9)),
                      ),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          for (var i = 1; i <= 6; i++)
                            TweenAnimationBuilder<double>(
                              tween: Tween(begin: 0, end: 1),
                              duration: Duration(milliseconds: 300 + i * 90),
                              curve: Curves.easeOutBack,
                              builder: (_, s, child) => Transform.scale(
                                scale: 0.6 + 0.4 * s,
                                child: child,
                              ),
                              child: Container(
                                width: 37,
                                height: 37,
                                decoration: BoxDecoration(
                                  color: i <= level
                                      ? LwColors.yellow
                                      : context.c(0xF1EDF2),
                                  shape: BoxShape.circle,
                                ),
                                alignment: Alignment.center,
                                child: LwSvg(
                                  i <= level ? 'lvl_star_on' : 'lvl_star_off',
                                  width: 21,
                                  height: 21,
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
                        height: 53.0 * (level - 1) + 7,
                        color: const Color(0xFFB274D3),
                      ),
                    ),
                    Column(
                      children: [for (var n = 1; n <= 6; n++) milestone(n)],
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                if (level < 6)
                  Container(
                    height: 49,
                    padding: const EdgeInsets.only(left: 13, right: 7),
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
                                'Next level: UGX ${ugx(levelLimits[level])}',
                                style: lwText(
                                  13,
                                  weight: FontWeight.w700,
                                  color: ink,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                dueLabel == null
                                    ? 'Repay your next loan on time'
                                    : 'Repay your loan by $dueLabel',
                                style: lwText(11, color: c.inkSoft),
                              ),
                            ],
                          ),
                        ),
                        if (dueLabel != null)
                          LwPressable(
                            onTap: onRepay,
                            child: Container(
                              width: 104,
                              height: 35,
                              decoration: BoxDecoration(
                                color: context.isDark
                                    ? const Color(0xFF9B50C9)
                                    : const Color(0xFF18151C),
                                borderRadius: BorderRadius.circular(18),
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                'Repay now',
                                style: lwText(
                                  12,
                                  weight: FontWeight.w700,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
