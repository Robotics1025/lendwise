import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';
import '../verify/verify_result_screens.dart' show IdProblemScreen;

/// The four rules on the SC1 sheet. Bodies for rules 2–4 come from the
/// previous LendWise app; the design shows them collapsed.
const scamRules = [
  (
    'scam_lock',
    'Never share your PIN or SMS code',
    'No one from LendWise will ever ask for it. Not on a call, SMS or WhatsApp.',
  ),
  (
    'scam_coins',
    'Never pay to get a loan',
    'LendWise never asks for a fee before sending you a loan. Anyone who does is a scammer.',
  ),
  (
    'scam_phone',
    'Use only the LendWise app',
    'Apply, repay and talk to us only in this app. We do not lend through agents or social media.',
  ),
  (
    'scam_link',
    "Don't tap unknown links",
    'We never send links that ask for your PIN, ID or money. Delete them.',
  ),
];

/// SC1 "Stay safe from scams", shown once before the first loan request.
/// Returns true for "I understand".
Future<bool> showScamSafetySheet(BuildContext context) async {
  final c = context.lw;
  final target = lwNavigatorKey.currentContext ?? context;
  final ok = await showModalBottomSheet<bool>(
    context: target,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: BoxConstraints(
      maxWidth: 520,
      maxHeight: MediaQuery.sizeOf(target).height * 0.9,
    ),
    backgroundColor: c.sheet,
    barrierColor: c.shade,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    sheetAnimationStyle: const AnimationStyle(
      duration: Duration(milliseconds: 300),
      curve: Curves.easeOutCubic,
    ),
    builder: (ctx) => const _ScamSheet(),
  );
  return ok ?? false;
}

class _ScamSheet extends StatefulWidget {
  const _ScamSheet();

  @override
  State<_ScamSheet> createState() => _ScamSheetState();
}

class _ScamSheetState extends State<_ScamSheet> {
  int _open = 0;

  @override
  Widget build(BuildContext context) {
    final ink = context.c(0x211A25);
    final body = context.c(0x5B6560);
    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 10, 24, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 5,
              decoration: BoxDecoration(
                color: context.c(0xD5DBD7),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
            const SizedBox(height: 18),
            TweenAnimationBuilder<double>(
              tween: Tween(begin: 0.85, end: 1),
              duration: const Duration(milliseconds: 500),
              curve: Curves.easeOutBack,
              builder: (_, s, child) => Transform.scale(scale: s, child: child),
              child: const LwSvg('scam_art', width: 220, height: 150),
            ),
            const SizedBox(height: 14),
            Text(
              'Stay safe from scams',
              textAlign: TextAlign.center,
              style: lwText(26, weight: FontWeight.w700, color: ink),
            ),
            const SizedBox(height: 6),
            Text(
              'Follow these rules to keep your money safe',
              textAlign: TextAlign.center,
              style: lwText(
                15,
                weight: FontWeight.w500,
                color: context.isDark
                    ? const Color(0xFFE4B7FF)
                    : const Color(0xFF65218B),
              ),
            ),
            const SizedBox(height: 20),
            for (final (i, (icon, title, text)) in scamRules.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => setState(() => _open = _open == i ? -1 : i),
                  child: Row(
                    crossAxisAlignment: _open == i
                        ? CrossAxisAlignment.start
                        : CrossAxisAlignment.center,
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: context.c(0xF1E8F6),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        alignment: Alignment.center,
                        child: LwSvg(icon, width: 22, height: 22),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: AnimatedSize(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOut,
                          alignment: Alignment.topCenter,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                style: lwText(
                                  15,
                                  weight: FontWeight.w700,
                                  color: ink,
                                ),
                              ),
                              if (_open == i) ...[
                                const SizedBox(height: 4),
                                Text(
                                  text,
                                  style: lwText(
                                    14,
                                    color: body,
                                  ).copyWith(height: 20 / 14),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      AnimatedRotation(
                        turns: _open == i ? 0.5 : 0,
                        duration: const Duration(milliseconds: 220),
                        child: LwSvg(
                          'scam_chev_down',
                          width: 16,
                          height: 16,
                          color: ink,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 10),
            LwPressable(
              onTap: () => Navigator.of(context).pop(true),
              child: Container(
                constraints: const BoxConstraints(minHeight: 56),
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFF7832A1),
                  borderRadius: BorderRadius.circular(28),
                ),
                alignment: Alignment.center,
                child: Text(
                  'I understand',
                  textAlign: TextAlign.center,
                  style: lwText(
                    17,
                    weight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// B5 "Request sent", O4 "Offer accepted" and other check-mark pages.
class SuccessScreen extends StatelessWidget {
  const SuccessScreen({
    super.key,
    required this.title,
    required this.body,
    required this.button,
    required this.onButton,
  });

  final String title;
  final String body;
  final String button;
  final VoidCallback onButton;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            children: [
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) => SingleChildScrollView(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: box.maxHeight),
                      child: IntrinsicHeight(
                        child: Column(
                          children: [
                            const Spacer(flex: 177),
                            TweenAnimationBuilder<double>(
                              tween: Tween(begin: 0.6, end: 1),
                              duration: const Duration(milliseconds: 420),
                              curve: Curves.easeOutBack,
                              builder: (_, s, child) =>
                                  Transform.scale(scale: s, child: child),
                              child: Container(
                                width: 84,
                                height: 84,
                                decoration: BoxDecoration(
                                  color: c.lavender,
                                  shape: BoxShape.circle,
                                ),
                                alignment: Alignment.center,
                                child: LwSvg(
                                  'icon_check_44',
                                  width: 44,
                                  height: 44,
                                  color: context.isDark
                                      ? const Color(0xFFDCB0F4)
                                      : const Color(0xFF612785),
                                ),
                              ),
                            ),
                            const SizedBox(height: 24),
                            Text(
                              title,
                              textAlign: TextAlign.center,
                              style: lwText(26, weight: FontWeight.w700, color: c.ink),
                            ),
                            const SizedBox(height: 18),
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 13),
                              child: Text(
                                body,
                                textAlign: TextAlign.center,
                                style: lwText(15, color: c.inkSoft),
                              ),
                            ),
                            const Spacer(flex: 322),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              LwButton(label: button, height: 53, onPressed: onButton),
            ],
          ),
        ),
      ),
    );
  }
}

/// BS1–BS5: the reasons a loan request cannot go ahead.
abstract final class BorrowStops {
  static Widget repayFirst({
    required String leftToRepay,
    required String repayBy,
    required VoidCallback onRepay,
    required VoidCallback onHome,
    required VoidCallback onBack,
    required VoidCallback onHelp,
  }) => IdProblemScreen(
    icon: 'bs_info',
    badge: LwColors.updateBlue,
    title: 'Repay your current loan first',
    body: 'You can have one loan at a time. When this one is repaid you can borrow again, and on time moves you up a level.',
    checks: [('Left to repay', leftToRepay), ('Repay by', repayBy)],
    primary: 'Repay now',
    onPrimary: onRepay,
    secondary: 'Back to home',
    onSecondary: onHome,
    onBack: onBack,
    onHelp: onHelp,
  );

  static Widget notAvailable({
    required VoidCallback onHome,
    required VoidCallback onAsk,
    required VoidCallback onBack,
    required VoidCallback onHelp,
  }) => IdProblemScreen(
    icon: 'bs_lock',
    badge: LwColors.warnAmber,
    title: 'Not available yet',
    body: 'Your borrowing limit is below the smallest loan of UGX 50,000. Our team will review your limit. We will let you know.',
    primary: 'Back to home',
    onPrimary: onHome,
    secondary: 'Ask us why',
    onSecondary: onAsk,
    onBack: onBack,
    onHelp: onHelp,
  );

  static Widget aboveLimit({
    required int max,
    required int level,
    required VoidCallback onUseMax,
    required VoidCallback onChange,
    required VoidCallback onBack,
    required VoidCallback onHelp,
  }) => IdProblemScreen(
    icon: 'bs_up',
    badge: LwColors.warnAmber,
    title: 'That is above your limit',
    body:
        'You can borrow up to UGX ${ugx(max)} on Level $level. Repay on time to move up and borrow more.',
    primary: 'Borrow UGX ${ugx(max)}',
    onPrimary: onUseMax,
    secondary: 'Change amount',
    onSecondary: onChange,
    onBack: onBack,
    onHelp: onHelp,
  );

  static Widget expired({
    required VoidCallback onNewLoan,
    required VoidCallback onHome,
    required VoidCallback onBack,
    required VoidCallback onHelp,
  }) => IdProblemScreen(
    icon: 'bs_clock',
    badge: const Color(0xFF8839B7),
    title: 'This offer has expired',
    body: 'This offer closed before it was accepted. You can ask for a new loan whenever you are ready.',
    primary: 'Ask for a new loan',
    onPrimary: onNewLoan,
    secondary: 'Back to home',
    onSecondary: onHome,
    onBack: onBack,
    onHelp: onHelp,
  );

  static Widget declined({
    required String reason,
    required String requested,
    required String decided,
    required VoidCallback onHome,
    required VoidCallback onTalk,
    required VoidCallback onBack,
    required VoidCallback onHelp,
  }) => IdProblemScreen(
    icon: 'bs_x',
    badge: const Color(0xFFE5484D),
    title: 'Not approved this time',
    body: reason,
    checks: [('Requested', requested), ('Decided', decided)],
    primary: 'Back to home',
    onPrimary: onHome,
    secondary: 'Talk to us',
    onSecondary: onTalk,
    onBack: onBack,
    onHelp: onHelp,
  );
}

enum ApplicationStatus { offerReady, received, notApproved, expired, checking }

class ApplicationRow {
  const ApplicationRow(
    this.amount,
    this.sent,
    this.status, {
    this.reference,
    this.decided,
    this.reason,
  });

  final int amount;
  final DateTime sent;
  final ApplicationStatus status;
  final String? reference;
  final DateTime? decided;

  /// Why it was not approved, when it was not.
  final String? reason;

  ApplicationRow copyWith(ApplicationStatus status, {DateTime? decided, String? reason}) =>
      ApplicationRow(amount, sent, status,
          reference: reference,
          decided: decided ?? this.decided,
          reason: reason ?? this.reason);
}

/// AP1 "Applications".
class ApplicationsScreen extends StatelessWidget {
  const ApplicationsScreen({
    super.key,
    required this.rows,
    required this.onBack,
    required this.onOpen,
  });

  final List<ApplicationRow> rows;
  final VoidCallback onBack;
  final ValueChanged<ApplicationRow> onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    (String, Color, Color) badge(ApplicationStatus s) => switch (s) {
      ApplicationStatus.offerReady => (
        'Offer ready',
        context.c(0xEAF7EE),
        context.isDark ? const Color(0xFF86EFAC) : const Color(0xFF11602F),
      ),
      ApplicationStatus.received => (
        'Loan received',
        context.isDark ? const Color(0xFF1E2A44) : const Color(0xFFE8EEFF),
        context.isDark ? const Color(0xFF93B4FF) : const Color(0xFF2563EB),
      ),
      ApplicationStatus.notApproved => (
        'Not approved',
        context.c(0xFDECEC),
        const Color(0xFFD93F3F),
      ),
      ApplicationStatus.expired => (
        'Offer expired',
        context.isDark ? const Color(0xFF2B2531) : const Color(0xFFEEF0EF),
        context.c(0x67736C),
      ),
      ApplicationStatus.checking => (
        'Checking',
        context.c(0xEEDBFA),
        context.c(0x442055),
      ),
    };
    return Scaffold(
      backgroundColor: context.c(0xF5F7F5),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          children: [
            Row(
              children: [
                LwPressable(
                  onTap: onBack,
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: c.surface,
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: LwSvg(
                      'chev_left_22',
                      width: 22,
                      height: 22,
                      color: c.ink,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Applications',
                    style: lwText(
                      18,
                      weight: FontWeight.w700,
                      color: c.inkStrong,
                      height: 1.3,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(
                children: [
                  for (final (i, r) in rows.indexed)
                    GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => onOpen(r),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        decoration: BoxDecoration(
                          border: i == rows.length - 1
                              ? null
                              : Border(
                                  bottom: BorderSide(
                                    color: context.c(0xE4E9E6),
                                  ),
                                ),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'UGX ${ugx(r.amount)}',
                                    style: lwText(
                                      16,
                                      weight: FontWeight.w600,
                                      color: c.inkStrong,
                                      height: 1.3,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Sent ${shortDate(r.sent)}',
                                    style: lwText(
                                      13,
                                      color: context.c(0x67736C),
                                      height: 1.3,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Builder(
                              builder: (context) {
                                final (label, bg, fg) = badge(r.status);
                                return Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 6,
                                  ),
                                  decoration: BoxDecoration(
                                    color: bg,
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Text(
                                    label,
                                    style: lwText(
                                      13,
                                      weight: FontWeight.w600,
                                      color: fg,
                                      height: 1.3,
                                    ),
                                  ),
                                );
                              },
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
