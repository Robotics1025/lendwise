import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// Where the ID check is, as the API reports it.
enum VerifyStage { notStarted, checking, verified, rejected }

/// "Verify your ID" status: one page for every stage of the ID check, in the
/// style of the Figma "Automatic checks" frames, with a progress timeline.
class VerifyStatusScreen extends StatelessWidget {
  const VerifyStatusScreen({
    super.key,
    required this.stage,
    required this.onBack,
    required this.onPrimary,
    required this.onSecondary,
    this.submittedAt,
    this.decidedAt,
    this.reason,
  });

  final VerifyStage stage;
  final DateTime? submittedAt;
  final DateTime? decidedAt;

  /// Why the check failed, in the borrower's words.
  final String? reason;
  final VoidCallback onBack;
  final VoidCallback onPrimary;
  final VoidCallback onSecondary;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink = context.c(0x211825);
    final soft = context.c(0x62566C);
    final purple = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1);
    final when = DateFormat('d MMM y, HH:mm');

    final (String icon, String title, String body, String primary, String secondary) = switch (stage) {
      VerifyStage.notStarted => (
          'need_shield',
          'Verify your ID to borrow',
          'It takes about 5 minutes. You need your Ugandan National ID card and a bright place.',
          'Start verification',
          'Back to Home',
        ),
      VerifyStage.checking => (
          'need_clock',
          'We’re checking your ID',
          'We’ll let you know when the check is complete. Borrowing becomes available after your identity is verified and your profile is complete.',
          'Back to Home',
          'Get help',
        ),
      VerifyStage.verified => (
          'need_shield',
          'Your ID is verified',
          'Your National ID details matched. You can now ask for a loan.',
          'Back to Home',
          'See my details',
        ),
      VerifyStage.rejected => (
          'pd_info',
          'We couldn’t verify your ID',
          reason ?? 'Some details did not match your National ID. Check them and send them again.',
          'Fix my details',
          'Get help',
        ),
    };

    // Timeline: submitted, checked, decided.
    final steps = [
      (
        'ID submitted',
        submittedAt == null ? 'Not yet' : when.format(submittedAt!),
        stage != VerifyStage.notStarted,
      ),
      (
        'Checked with the national ID registry',
        stage == VerifyStage.checking ? 'In progress' : (stage == VerifyStage.notStarted ? 'Waiting' : 'Done'),
        stage == VerifyStage.verified || stage == VerifyStage.rejected,
      ),
      (
        stage == VerifyStage.rejected ? 'Needs your attention' : 'Verified',
        decidedAt == null ? 'Usually within a few hours' : when.format(decidedAt!),
        stage == VerifyStage.verified || stage == VerifyStage.rejected,
      ),
    ];
    final current = switch (stage) {
      VerifyStage.notStarted => 0,
      VerifyStage.checking => 1,
      _ => 3,
    };

    Widget step(int i) {
      final (label, detail, done) = steps[i];
      final active = i == current;
      final failed = stage == VerifyStage.rejected && i == 2;
      final last = i == steps.length - 1;
      // 22 px dots centred on the 20 px first line of each label; the line
      // runs unbroken from one dot to the next.
      const dotSize = 22.0;
      final Widget marker = failed
          ? Container(
              width: dotSize,
              height: dotSize,
              decoration: const BoxDecoration(color: LwColors.coral, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Text('!', style: lwText(13, weight: FontWeight.w700, color: Colors.white, height: 1)),
            )
          : done
              ? Container(
                  width: dotSize,
                  height: dotSize,
                  decoration: BoxDecoration(color: purple, shape: BoxShape.circle),
                  alignment: Alignment.center,
                  child: const LwSvg('check_white_26', width: 12, height: 12),
                )
              : active
                  ? Container(
                      width: dotSize,
                      height: dotSize,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: c.surface,
                        border: Border.all(color: purple, width: 2),
                      ),
                      alignment: Alignment.center,
                      child: SizedBox(width: 8, height: 8, child: _Pulse(color: purple)),
                    )
                  : Container(
                      width: dotSize,
                      height: dotSize,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: c.surface,
                        border: Border.all(color: context.c(0xD9D2DD), width: 2),
                      ),
                    );
      return IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              width: dotSize,
              child: Column(
                children: [
                  marker,
                  if (!last)
                    Expanded(
                      child: Container(width: 2, color: done ? purple : context.c(0xE4DCE8)),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Padding(
                padding: EdgeInsets.only(top: 1, bottom: last ? 0 : 18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label,
                        style: lwText(15,
                            weight: done || active ? FontWeight.w600 : FontWeight.w500,
                            color: done || active ? ink : soft,
                            height: 1.3)),
                    const SizedBox(height: 2),
                    Text(detail, style: lwText(13, color: soft, height: 1.3)),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 24, 0),
              child: Row(
                children: [
                  Semantics(
                    button: true,
                    label: 'Back',
                    child: LwPressable(
                      onTap: onBack,
                      child: SizedBox(
                        width: 44,
                        height: 44,
                        child: Center(child: LwSvg('help_back', width: 22, height: 22, color: ink)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      'Verify your ID',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: lwText(17, weight: FontWeight.w600, color: ink, height: 1.35),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 0),
              child: Container(height: 1, color: context.c(0xEBE2ED)),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 36, 24, 24),
                children: [
                  Center(
                    child: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
                      alignment: Alignment.center,
                      child: LwSvg(icon, width: 30, height: 30,
                          color: stage == VerifyStage.rejected ? LwColors.coral : purple),
                    ),
                  ),
                  const SizedBox(height: 20),
                  Text(title,
                      textAlign: TextAlign.center,
                      style: lwText(28, weight: FontWeight.w700, color: ink, height: 1.3)),
                  const SizedBox(height: 12),
                  Text(body, textAlign: TextAlign.center, style: lwText(16, color: soft, height: 1.35)),
                  const SizedBox(height: 28),
                  Container(
                    padding: const EdgeInsets.fromLTRB(16, 18, 16, 18),
                    decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('PROGRESS',
                            style: lwText(12, weight: FontWeight.w700, color: soft, height: 1.3)),
                        const SizedBox(height: 14),
                        for (var i = 0; i < steps.length; i++) step(i),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
              child: (MediaQuery.sizeOf(context).width < 360 ||
                      MediaQuery.textScalerOf(context).scale(1) > 1.2)
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _Wide(primary, yellow: true, onTap: onPrimary),
                        const SizedBox(height: 10),
                        _Wide(secondary, onTap: onSecondary),
                      ],
                    )
                  : Row(
                      children: [
                        Expanded(child: _Wide(secondary, onTap: onSecondary)),
                        const SizedBox(width: 10),
                        Expanded(child: _Wide(primary, yellow: true, onTap: onPrimary)),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Wide extends StatelessWidget {
  const _Wide(this.label, {required this.onTap, this.yellow = false});

  final String label;
  final VoidCallback onTap;
  final bool yellow;

  @override
  Widget build(BuildContext context) => LwPressable(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: yellow ? LwColors.yellow : context.lw.surface,
            borderRadius: BorderRadius.circular(14),
            border: yellow ? null : Border.all(color: context.c(0xE4DCE8)),
          ),
          child: Text(label,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: lwText(16,
                  weight: FontWeight.w600,
                  color: yellow ? const Color(0xFF211825) : context.c(0x211825),
                  height: 1.35)),
        ),
      );
}

/// A soft breathing dot for the step that is happening now.
class _Pulse extends StatefulWidget {
  const _Pulse({required this.color});

  final Color color;

  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))
    ..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: Tween(begin: 0.35, end: 1.0).animate(_c),
        child: DecoratedBox(
          decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle),
        ),
      );
}
