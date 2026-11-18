import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// The borrower's limit, level and the ladder above it, from `GET /v1/me/borrowing-limit`.
class CreditLevelScreen extends StatefulWidget {
  final AppState appState;
  const CreditLevelScreen({super.key, required this.appState});

  @override
  State<CreditLevelScreen> createState() => _CreditLevelScreenState();
}

class _CreditLevelScreenState extends State<CreditLevelScreen> {
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      await widget.appState.fetchBorrowingLimit();
      if (mounted) setState(() => _error = null);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  /// One level in the list: finished levels are ticked, the current one is solid green,
  /// the next shows how to reach it, and the ones after are locked.
  Widget _levelRow(
    Map<String, dynamic> rung,
    int? current,
    String? howTo,
    int index,
  ) {
    final level = rung['level'] as int? ?? 0;
    final done = current != null && level < current;
    final here = level == current;
    final next = current != null && level == current + 1;
    final lw = context.lw;
    final strong = here || done || next;
    final subtitle = here
        ? 'You are here'
        : next
        ? (howTo ?? 'Repay your current loan on time')
        : done
        ? 'Unlocked'
        : 'Locked';
    return Appear(
      delay: 60 * index,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        decoration: BoxDecoration(
          color: here ? lw.brandMint.withValues(alpha: 0.14) : lw.surface,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: here ? lw.brandGreenText : lw.surfaceRaised,
            width: here ? 1.5 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: here
                    ? lw.brandGreenText
                    : done || next
                    ? lw.brandMint.withValues(alpha: 0.18)
                    : lw.surfaceRaised,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                '$level',
                style: TextStyle(
                  color: here
                      ? Colors.white
                      : strong
                      ? lw.brandGreenText
                      : lw.textMuted,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Level $level',
                    style: TextStyle(
                      color: strong ? lw.text : lw.textMuted,
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: TextStyle(
                      color: here ? lw.brandGreenText : lw.textMuted,
                      fontSize: 13,
                      fontWeight: here ? FontWeight.w600 : FontWeight.w400,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Text(
              shillings(rung['limit']),
              style: TextStyle(
                color: strong ? lw.text : lw.textMuted,
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
            ),
            if (done) ...[
              const SizedBox(width: 8),
              Icon(
                LucideIcons400.circleCheck,
                size: 20,
                color: lw.brandGreenText,
              ),
            ] else if (!here && !next) ...[
              const SizedBox(width: 8),
              Icon(LucideIcons400.lock, size: 18, color: lw.textMuted),
            ],
          ],
        ),
      ),
    );
  }

  /// The level badge: a ring that fills to show how far up the ladder the borrower is.
  Widget _emblem(int level, int top) {
    final lw = context.lw;
    final share = top == 0 ? 0.0 : level / top;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: share),
      duration: Duration(
        milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 900,
      ),
      curve: Curves.easeOutCubic,
      builder: (context, value, _) => SizedBox(
        width: 116,
        height: 116,
        child: Stack(
          alignment: Alignment.center,
          children: [
            SizedBox.expand(
              child: CircularProgressIndicator(
                value: value,
                strokeWidth: 8,
                strokeCap: StrokeCap.round,
                backgroundColor: lw.surfaceRaised,
                color: lw.brandGreenText,
              ),
            ),
            Container(
              width: 86,
              height: 86,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [lw.brandMint, lw.brandGreenText],
                ),
              ),
              child: Text(
                '$level',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 40,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// An amount that counts up from zero when the screen opens.
  Widget _countUp(Object? amount, TextStyle style) {
    final target = double.tryParse('$amount') ?? 0;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: target),
      duration: Duration(
        milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 900,
      ),
      curve: Curves.easeOutCubic,
      builder: (context, value, _) =>
          Text(shillings(value.round()), style: style),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final limit = widget.appState.limitDetails;
      final levels = (limit?['levels'] as List? ?? const [])
          .cast<Map<String, dynamic>>();
      final level = limit?['level'] as int?;
      final frozen = limit?['status'] == 'frozen';
      final howTo = limit?['how_to_increase'] as String?;
      final next = limit?['next_limit'];
      final lw = context.lw;
      return DetailPage(
        title: 'My level',
        subtitle: 'Repay on time to unlock higher amounts.',
        onRefresh: _load,
        children: [
          if (limit == null)
            _error == null ? const LoadingView() : ErrorLine(_error)
          else ...[
            Column(
              key: const ValueKey('limit-card'),
              children: [
                if (level != null) _emblem(level, levels.length),
                const SizedBox(height: 10),
                if (level != null)
                  Text(
                    levels.isEmpty
                        ? 'Level $level'
                        : 'Level $level of ${levels.length}',
                    style: TextStyle(
                      color: lw.brandGreenText,
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                const SizedBox(height: 4),
                _countUp(
                  limit['limit'],
                  TextStyle(
                    color: lw.text,
                    fontSize: 34,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  'is the most you can borrow now',
                  style: TextStyle(color: lw.textMuted, fontSize: 14),
                ),
              ],
            ),
            const SizedBox(height: 20),
            if (frozen && howTo != null)
              NoticeBanner(
                icon: LucideIcons400.lock,
                tone: Tone.warning,
                message: howTo,
              )
            else if (next != null)
              Appear(
                child: Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: lw.surfaceRaised,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: lw.brandMint.withValues(alpha: 0.18),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          LucideIcons400.trendingUp,
                          color: lw.brandGreenText,
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Next: ${shillings(next)}',
                              style: TextStyle(
                                color: lw.text,
                                fontSize: 16,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            if (howTo != null) ...[
                              const SizedBox(height: 2),
                              Text(
                                howTo,
                                style: TextStyle(
                                  color: lw.textMuted,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (levels.isNotEmpty) ...[
              const SizedBox(height: 26),
              Text(
                'Levels',
                style: TextStyle(
                  color: lw.text,
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              for (var i = 0; i < levels.length; i++)
                _levelRow(levels[i], level, howTo, i),
            ],
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFFFFF7E6),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Text(
                'Pay any amount, any time before your date. If a payment is 30 days late, '
                'you go back to Level 1.',
                style: TextStyle(
                  color: Color(0xFF7A4B00),
                  fontSize: 14,
                  height: 1.4,
                ),
              ),
            ),
          ],
        ],
      );
    },
  );
}
