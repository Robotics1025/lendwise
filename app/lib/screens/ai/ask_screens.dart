import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

/// One saved Ask LendWise conversation.
class AiChat {
  AiChat({required this.title, required this.shared, this.balance, this.dueDate});

  final String title;

  /// Whether the borrower allowed account details for this chat.
  final bool shared;
  final int? balance;
  final DateTime? dueDate;
}

Color _ink(BuildContext c) => c.c(0x241A2A);
Color _soft(BuildContext c) => c.c(0x655B6D);
Color _tint(BuildContext c) => c.c(0xF2E7F7);
Color _purple(BuildContext c) =>
    c.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF65218B);

/// Page frame shared by AI1–AI5: round back button and a 22 px title.
class _AiPage extends StatelessWidget {
  const _AiPage({required this.title, required this.onBack, required this.children});

  final String title;
  final VoidCallback onBack;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: context.lw.page,
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 3, 20, 40),
            children: [
              Row(
                children: [
                  Semantics(
                    button: true,
                    label: 'Back',
                    child: LwPressable(
                      onTap: onBack,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                            color: context.lw.surface, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: LwSvg('ai_back', width: 22, height: 22, color: _purple(context)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(title,
                        style: lwText(22, weight: FontWeight.w700, color: _ink(context))),
                  ),
                ],
              ),
              ...children,
            ],
          ),
        ),
      );
}

class _Hero extends StatelessWidget {
  const _Hero({required this.icon, required this.title, required this.body});

  final String icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.fromLTRB(16, 15, 16, 22),
        decoration: BoxDecoration(color: _tint(context), borderRadius: BorderRadius.circular(21)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                LwSvg(icon, width: 24, height: 24, color: _purple(context)),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(title,
                      style: lwText(19, weight: FontWeight.w700, color: _ink(context))),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(body, style: lwText(14, color: _soft(context), height: 1.3)),
          ],
        ),
      );
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.title, required this.detail, required this.onTap});

  final String icon;
  final String title;
  final String detail;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: LwPressable(
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 67),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
                color: context.lw.surface, borderRadius: BorderRadius.circular(16)),
            child: Row(
              children: [
                Container(
                  width: 39,
                  height: 39,
                  decoration: BoxDecoration(
                      color: _tint(context), borderRadius: BorderRadius.circular(12)),
                  alignment: Alignment.center,
                  child: LwSvg(icon, width: 21, height: 21, color: _purple(context)),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: lwText(15, weight: FontWeight.w700, color: _ink(context))),
                      const SizedBox(height: 4),
                      Text(detail, style: lwText(12, color: _soft(context))),
                    ],
                  ),
                ),
                LwSvg('ai_right', width: 18, height: 18, color: _purple(context)),
              ],
            ),
          ),
        ),
      );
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
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          alignment: Alignment.centerLeft,
          decoration: BoxDecoration(
            color: yellow ? LwColors.yellow : _tint(context),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Text(label,
              style: lwText(15,
                  weight: FontWeight.w700,
                  color: yellow ? const Color(0xFF281B2D) : _purple(context))),
        ),
      );
}

/// AI1 "AI features".
class AiFeaturesScreen extends StatelessWidget {
  const AiFeaturesScreen({
    super.key,
    required this.onBack,
    required this.onOpen,
  });

  final VoidCallback onBack;

  /// "ask", "access" or "history".
  final ValueChanged<String> onOpen;

  @override
  Widget build(BuildContext context) => _AiPage(
        title: 'AI features',
        onBack: onBack,
        children: [
          const SizedBox(height: 21),
          const _Hero(
            icon: 'ai_spark',
            title: 'Ask LendWise',
            body:
                'Get help with loans and repayments. You choose whether to share account details.',
          ),
          const SizedBox(height: 5),
          _Row(
              icon: 'ai_chat',
              title: 'What it can do',
              detail: 'See examples and try the assistant',
              onTap: () => onOpen('ask')),
          _Row(
              icon: 'ai_lock',
              title: 'What it can access',
              detail: 'Manage requests for account details',
              onTap: () => onOpen('access')),
          _Row(
              icon: 'ai_hist',
              title: 'Chat history',
              detail: 'Open or clear your AI chats',
              onTap: () => onOpen('history')),
        ],
      );
}

/// AI2 "What it can access": ask each time or general help only.
class AiAccessScreen extends StatefulWidget {
  const AiAccessScreen({
    super.key,
    required this.askEachTime,
    required this.onChanged,
    required this.onBack,
  });

  final bool askEachTime;
  final ValueChanged<bool> onChanged;
  final VoidCallback onBack;

  @override
  State<AiAccessScreen> createState() => _AiAccessScreenState();
}

class _AiAccessScreenState extends State<AiAccessScreen> {
  late bool _ask = widget.askEachTime;

  Widget _option(String title, String body, bool value) {
    final on = _ask == value;
    return Semantics(
      selected: on,
      button: true,
      child: GestureDetector(
        onTap: () {
          setState(() => _ask = value);
          widget.onChanged(value);
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
          decoration: BoxDecoration(
            color: on ? _tint(context) : context.lw.surface,
            borderRadius: BorderRadius.circular(17),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title,
                        style: lwText(16, weight: FontWeight.w700, color: _ink(context))),
                    const SizedBox(height: 6),
                    Text(body, style: lwText(13, color: _soft(context), height: 1.3)),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              SizedBox(
                width: 20,
                child: on
                    ? LwSvg('ai_check', width: 20, height: 20, color: _purple(context))
                    : null,
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => _AiPage(
        title: 'What it can access',
        onBack: widget.onBack,
        children: [
          const SizedBox(height: 22),
          Text('Choose whether the assistant can request account details.',
              style: lwText(16, color: _soft(context), height: 1.3)),
          const SizedBox(height: 16),
          _option('Ask each time', 'Allow the assistant to ask for access for one chat.', true),
          const SizedBox(height: 12),
          _option('General help only', 'Answer without accessing account details.', false),
          const SizedBox(height: 26),
          const _Hero(
            icon: 'ai_lock',
            title: 'Only what you approve',
            body:
                'You can share your repayment schedule for one chat. The assistant never needs your PIN, card details or ID.',
          ),
        ],
      );
}

/// AI3 "Ask LendWise".
class AskLendWiseScreen extends StatelessWidget {
  const AskLendWiseScreen({super.key, required this.onBack, required this.onOpen});

  final VoidCallback onBack;

  /// "schedule", "loans", "topics" or "features".
  final ValueChanged<String> onOpen;

  @override
  Widget build(BuildContext context) => _AiPage(
        title: 'Ask LendWise',
        onBack: onBack,
        children: [
          const SizedBox(height: 24),
          const _Hero(
            icon: 'ai_spark',
            title: 'How can I help?',
            body:
                'Ask this AI assistant about loans, repayments or where to find something in the app.',
          ),
          const SizedBox(height: 12),
          _Row(
              icon: 'ai_lock',
              title: 'Explain my repayment schedule',
              detail: 'You choose whether to share it',
              onTap: () => onOpen('schedule')),
          _Row(
              icon: 'ai_chat',
              title: 'Where can I find my loan status?',
              detail: 'Open My loans',
              onTap: () => onOpen('loans')),
          _Row(
              icon: 'ai_hist',
              title: 'Browse support topics',
              detail: 'Find more ways to get help',
              onTap: () => onOpen('topics')),
          _Row(
              icon: 'ai_lock',
              title: 'AI features',
              detail: 'Manage access and chat history',
              onTap: () => onOpen('features')),
        ],
      );
}

/// AI4: the schedule answer, shared for this chat or kept general.
class AiAnswerScreen extends StatelessWidget {
  const AiAnswerScreen({
    super.key,
    required this.chat,
    required this.onBack,
    required this.onMyLoans,
  });

  final AiChat chat;
  final VoidCallback onBack;
  final VoidCallback onMyLoans;

  @override
  Widget build(BuildContext context) {
    final shared = chat.shared && chat.balance != null && chat.dueDate != null;
    return _AiPage(
      title: 'Ask LendWise',
      onBack: onBack,
      children: [
        const SizedBox(height: 26),
        Padding(
          padding: const EdgeInsets.only(left: 34),
          child: Text(chat.title,
              style: lwText(16, weight: FontWeight.w700, color: _ink(context))),
        ),
        const SizedBox(height: 24),
        _Hero(
          icon: 'ai_chat',
          title: shared ? 'Your schedule' : 'Find your schedule',
          body: shared
              ? 'Balance due: UGX ${ugx(chat.balance!)}\n'
                  'Due date: ${DateFormat('d MMMM y').format(chat.dueDate!)}\n'
                  'Access applies to this chat only.'
              : 'Open My loans, select your loan and tap Details to see the due date and how much you have left to pay.',
        ),
        const SizedBox(height: 27),
        _Wide('Open My loans', yellow: true, onTap: onMyLoans),
        const SizedBox(height: 11),
        _Wide('Back to Ask LendWise', onTap: onBack),
      ],
    );
  }
}

/// AI5 "Chat history", with its empty state.
class AiHistoryScreen extends StatefulWidget {
  const AiHistoryScreen({
    super.key,
    required this.chats,
    required this.onBack,
    required this.onOpen,
  });

  final List<AiChat> chats;
  final VoidCallback onBack;
  final ValueChanged<AiChat> onOpen;

  @override
  State<AiHistoryScreen> createState() => _AiHistoryScreenState();
}

class _AiHistoryScreenState extends State<AiHistoryScreen> {
  Future<void> _clear() async {
    final ok = await showLwSheet<bool>(
      context,
      (ctx) => _AiSheet(
        icon: 'ai_hist',
        title: 'Clear AI chat history?',
        body: 'This removes your saved AI conversations. You can start a new chat at any time.',
        yes: 'Clear history',
        no: 'Cancel',
      ),
    );
    if (ok == true) setState(widget.chats.clear);
  }

  @override
  Widget build(BuildContext context) => _AiPage(
        title: 'Chat history',
        onBack: widget.onBack,
        children: [
          if (widget.chats.isEmpty) ...[
            const SizedBox(height: 140),
            Center(
              child: Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(color: _tint(context), shape: BoxShape.circle),
                alignment: Alignment.center,
                child: LwSvg('ai_hist', width: 30, height: 30, color: _purple(context)),
              ),
            ),
            const SizedBox(height: 18),
            Text('No saved chats',
                textAlign: TextAlign.center,
                style: lwText(20, weight: FontWeight.w700, color: _ink(context))),
            const SizedBox(height: 8),
            Text('Your AI chat history is empty.',
                textAlign: TextAlign.center, style: lwText(14, color: _soft(context))),
          ] else ...[
            const SizedBox(height: 13),
            for (final chat in widget.chats)
              _Row(
                icon: 'ai_hist',
                title: chat.title,
                detail: chat.shared ? 'Repayment details shared' : 'General answer',
                onTap: () => widget.onOpen(chat),
              ),
            const SizedBox(height: 20),
            _Wide('Clear chat history', onTap: _clear),
          ],
        ],
      );
}

/// The two AI overlays: allow access once, clear history.
class _AiSheet extends StatelessWidget {
  const _AiSheet({
    required this.icon,
    required this.title,
    required this.body,
    required this.yes,
    required this.no,
  });

  final String icon;
  final String title;
  final String body;
  final String yes;
  final String no;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.only(left: 2),
              child: Align(
                alignment: Alignment.centerLeft,
                child: LwSvg(icon, width: 22, height: 22, color: _purple(context)),
              ),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.only(left: 2),
              child: Text(title,
                  style: lwText(22, weight: FontWeight.w700, color: _ink(context))),
            ),
            const SizedBox(height: 6),
            Padding(
              padding: const EdgeInsets.only(left: 2),
              child: Text(body, style: lwText(14, color: _soft(context), height: 1.3)),
            ),
            const SizedBox(height: 22),
            _Wide(yes, yellow: true, onTap: () => Navigator.pop(context, true)),
            const SizedBox(height: 8),
            _Wide(no, onTap: () => Navigator.pop(context, false)),
          ],
        ),
      );
}

/// AI overlay "Share repayment details?". True when allowed for this chat.
Future<bool> showAllowAccessSheet(BuildContext context) async =>
    await showLwSheet<bool>(
      context,
      (ctx) => const _AiSheet(
        icon: 'ai_lock',
        title: 'Share repayment details?',
        body:
            'Allow Ask LendWise to see your due dates and repayment balance for this chat.',
        yes: 'Allow once',
        no: 'Keep answer general',
      ),
    ) ==
    true;
