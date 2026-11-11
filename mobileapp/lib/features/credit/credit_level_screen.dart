import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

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

  Widget _rung(Map<String, dynamic> rung, int? current, bool last) {
    final level = rung['level'] as int?;
    final reached = current != null && level != null && level <= current;
    final here = level == current;
    final color = reached ? context.lw.brandGreenText : context.lw.textMuted;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 34,
            child: Column(
              children: [
                CircleAvatar(
                  radius: 15,
                  backgroundColor: reached
                      ? context.lw.brandMint
                      : context.lw.surfaceRaised,
                  child: Icon(
                    reached ? LucideIcons300.check : LucideIcons300.lock,
                    size: 15,
                    color: reached ? context.lw.brandNavy : color,
                  ),
                ),
                if (!last)
                  Expanded(
                    child: Container(
                      width: 2,
                      color: reached
                          ? context.lw.brandMint
                          : context.lw.surfaceRaised,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 18, top: 4),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Level $level',
                          style: TextStyle(
                            color: context.lw.text,
                            fontSize: 16,
                            fontWeight: here
                                ? FontWeight.w700
                                : FontWeight.w500,
                          ),
                        ),
                        if (here) ...[
                          const SizedBox(height: 4),
                          const StatusChip('You are here', tone: Tone.positive),
                        ],
                      ],
                    ),
                  ),
                  Text(
                    shillings(rung['limit']),
                    style: TextStyle(
                      color: color,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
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
      return DetailPage(
        title: 'Credit level',
        subtitle: 'Repay on time to unlock higher amounts.',
        onRefresh: _load,
        children: [
          if (limit == null)
            _error == null ? const LoadingView() : ErrorLine(_error)
          else ...[
            LwCard(
              key: const ValueKey('limit-card'),
              color: context.isDark
                  ? context.lw.surfaceRaised
                  : context.lw.brandNavy,
              padding: const EdgeInsets.all(22),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    level == null ? 'Your limit' : 'Level $level · your limit',
                    style: TextStyle(
                      color: context.lw.textOnDarkMuted,
                      fontSize: 15,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    shillings(limit['limit']),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 34,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  if (limit['next_limit'] != null) ...[
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Icon(
                          LucideIcons300.trendingUp,
                          color: context.lw.brandMint,
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Next: ${shillings(limit['next_limit'])}',
                            style: TextStyle(
                              color: context.lw.brandMint,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),
            if (limit['how_to_increase'] != null)
              NoticeBanner(
                icon: frozen ? LucideIcons300.lock : LucideIcons300.lightbulb,
                tone: frozen ? Tone.warning : Tone.positive,
                message: '${limit['how_to_increase']}',
              ),
            if (levels.isNotEmpty) ...[
              const SizedBox(height: 26),
              Text(
                'Your ladder',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 14),
              for (var i = 0; i < levels.length; i++)
                _rung(levels[i], level, i == levels.length - 1),
            ],
            const SizedBox(height: 10),
            Text(
              'How to grow your limit',
              style: TextStyle(
                color: context.lw.text,
                fontSize: 19,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            for (final tip in const [
              'Pay each instalment on or before its due date.',
              'Repay your loan in full before borrowing again.',
              'Keep your Mobile Money number and ID details up to date.',
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      LucideIcons300.circleCheck,
                      size: 18,
                      color: context.lw.brandGreenText,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        tip,
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 15,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ],
      );
    },
  );
}
