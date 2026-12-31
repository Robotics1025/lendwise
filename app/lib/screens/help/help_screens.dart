import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

/// Facts the assistant answers with, from the borrower's account.
class SupportFacts {
  const SupportFacts({
    required this.limit,
    required this.level,
    this.leftToRepay,
    this.dueDate,
    this.failedPayoutAmount,
    this.failedPayoutLabel,
    this.failedPayoutRef,
  });

  final int limit;
  final int level;
  final int? leftToRepay;
  final DateTime? dueDate;
  final int? failedPayoutAmount;
  final String? failedPayoutLabel;
  final String? failedPayoutRef;
}

enum _Topic { borrowing, repaying, level, payoutFailed }

/// One message in the conversation.
class _Msg {
  const _Msg.assistant(this.child) : mine = false, text = null;
  const _Msg.mine(this.text) : mine = true, child = null;

  final bool mine;
  final Widget? child;
  final String? text;
}

Color _ink(BuildContext c) => c.c(0x201923);
Color _soft(BuildContext c) => c.c(0x615967);
Color _chip(BuildContext c) => c.c(0xF6F3F7);

class _Header extends StatelessWidget {
  const _Header({required this.title, required this.onBack, this.subtitle, this.onSearch});

  final String title;
  final String? subtitle;
  final VoidCallback onBack;
  final VoidCallback? onSearch;

  @override
  Widget build(BuildContext context) {
    Widget circle(String icon, VoidCallback onTap, String label) => Semantics(
          button: true,
          label: label,
          child: LwPressable(
            onTap: onTap,
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: context.lw.surface, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: LwSvg(icon, width: 20, height: 20, color: _ink(context)),
            ),
          ),
        );
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 3, 18, 0),
      child: Column(
        children: [
          SizedBox(
            height: 44,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Align(
                    alignment: Alignment.centerLeft,
                    child: circle('help_back', onBack, 'Back')),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 52),
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: lwText(20, weight: FontWeight.w700, color: _ink(context)),
                  ),
                ),
                if (onSearch != null)
                  Align(
                      alignment: Alignment.centerRight,
                      child: circle('help_search', onSearch!, 'Support topics')),
              ],
            ),
          ),
          if (subtitle != null)
            Text(subtitle!, style: lwText(12, color: _soft(context))),
        ],
      ),
    );
  }
}

/// S2 "Support Assistant": a guided conversation with tappable answers.
class SupportAssistantScreen extends StatefulWidget {
  const SupportAssistantScreen({
    super.key,
    required this.facts,
    required this.onBack,
    required this.onTopics,
    required this.onSeeLevel,
    required this.onRepay,
    required this.onAsk,
    this.startTopic,
    this.ask,
    this.onPerson,
    this.onBorrowAgain,
    this.onRoute,
    this.userAvatar,
    this.userName = '',
  });

  /// The borrower's photo and name, shown on their own messages (as in WhatsApp).
  final ImageProvider? userAvatar;
  final String userName;

  /// Sends a typed question to the backend assistant; null keeps the guided answers only.
  final Future<AssistantAnswer> Function(String text)? ask;

  /// Opens the live chat with a person.
  final VoidCallback? onPerson;

  /// Starts a new loan request (for example after a failed payout).
  final VoidCallback? onBorrowAgain;

  /// Opens an in-app screen the assistant suggests.
  final ValueChanged<String>? onRoute;

  final SupportFacts facts;
  final VoidCallback onBack;
  final VoidCallback onTopics;
  final VoidCallback onSeeLevel;
  final VoidCallback onRepay;

  /// Free-text questions go to Ask LendWise.
  final ValueChanged<String> onAsk;

  /// "borrowing", "repaying", "level" or "payout_failed" when opened from a prompt.
  final String? startTopic;

  @override
  State<SupportAssistantScreen> createState() => _SupportAssistantScreenState();
}

class _SupportAssistantScreenState extends State<SupportAssistantScreen> {
  final _msgs = <_Msg>[];
  final _scroll = ScrollController();
  final _input = TextEditingController();
  List<(String, VoidCallback)>? _actions;

  @override
  void initState() {
    super.initState();
    _msgs.add(_Msg.assistant(_openingChoices()));
    final t = switch (widget.startTopic) {
      'borrowing' => _Topic.borrowing,
      'repaying' => _Topic.repaying,
      'level' => _Topic.level,
      'payout_failed' => _Topic.payoutFailed,
      _ => null,
    };
    if (t != null) WidgetsBinding.instance.addPostFrameCallback((_) => _choose(t));
  }

  @override
  void dispose() {
    _scroll.dispose();
    _input.dispose();
    super.dispose();
  }

  void _say(String mine, Widget reply, {List<(String, VoidCallback)>? actions}) {
    setState(() {
      _msgs
        ..add(_Msg.mine(mine))
        ..add(_Msg.assistant(reply));
      _actions = actions;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(_scroll.position.maxScrollExtent,
            duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic);
      }
    });
  }

  void _restart() => setState(() {
        _msgs
          ..clear()
          ..add(_Msg.assistant(_openingChoices()));
        _actions = null;
      });

  Widget _bubbleTitle(String t) =>
      Text(t, style: lwText(14, weight: FontWeight.w700, color: _ink(context)));

  Widget _openingChoices() => Builder(builder: (context) {
        final first = widget.userName.trim().split(' ').first;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _bubbleTitle(first.isEmpty ? 'Hi, how can we help today?' : 'Hi $first, how can we help today?'),
            const SizedBox(height: 4),
            Text(
              'Ask me anything about borrowing, repaying or your level, or pick a topic below. '
              'You can talk to a real person at any time.',
              style: lwText(13, color: _soft(context), height: 1.35),
            ),
          ],
        );
      });

  Widget _pills(List<(String, VoidCallback)> pills, {int selected = -1}) => Builder(
        builder: (context) => Wrap(
          spacing: 9,
          runSpacing: 8,
          children: [
            for (final (i, (label, onTap)) in pills.indexed)
              GestureDetector(
                onTap: onTap,
                child: Container(
                  constraints: const BoxConstraints(minWidth: 89, minHeight: 32),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                    color: i == selected ? context.c(0xF0E6F5) : _chip(context),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  alignment: Alignment.center,
                  child: Text(label,
                      style: lwText(12,
                          weight: FontWeight.w500,
                          color: i == selected ? const Color(0xFF7832A1) : _ink(context))),
                ),
              ),
          ],
        ),
      );

  Widget _factCard(String title, String value, String detail) => Builder(
        builder: (context) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _bubbleTitle(title),
            const SizedBox(height: 10),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 192),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.fromLTRB(11, 7, 11, 12),
                decoration: BoxDecoration(
                  color: _chip(context),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(value,
                        style: lwText(18,
                            weight: FontWeight.w700,
                            color: context.isDark
                                ? const Color(0xFFDCB0F4)
                                : const Color(0xFF7832A1))),
                    const SizedBox(height: 6),
                    Text(detail,
                        style: lwText(12, weight: FontWeight.w500, color: _soft(context))),
                  ],
                ),
              ),
            ),
          ],
        ),
      );

  void _choose(_Topic t) {
    final f = widget.facts;
    switch (t) {
      case _Topic.borrowing:
        _say(
          'Borrowing',
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _bubbleTitle('What would you like to know?'),
              const SizedBox(height: 10),
              _pills([
                ('My limit', () => _limit()),
                ('My level', () => _choose(_Topic.level)),
              ]),
            ],
          ),
        );
      case _Topic.repaying:
        final left = f.leftToRepay;
        _say(
          'Repaying',
          left == null || left == 0
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _bubbleTitle('Nothing to repay'),
                    const SizedBox(height: 6),
                    Text('You have no open loan right now.',
                        style: lwText(13, color: _soft(context))),
                  ],
                )
              : _factCard('What you owe', 'UGX ${ugx(left)}',
                  'Due ${shortDate(f.dueDate!)} · pay any amount'),
          actions: left == null || left == 0
              ? [('Back', _restart)]
              : [('Back', _restart), ('Repay now', widget.onRepay)],
        );
      case _Topic.level:
        _say(
          'My level',
          _factCard('Your level', 'Level ${f.level} of 6', 'Repay on time to move up'),
          actions: [('Back', _restart), ('See my level', widget.onSeeLevel)],
        );
      case _Topic.payoutFailed:
        final amount = f.failedPayoutAmount ?? 0;
        final label = f.failedPayoutLabel ?? 'Mobile money';
        final ref = f.failedPayoutRef;
        _say(
          'My payout was not sent',
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _factCard(
                'Your payout was not sent',
                amount > 0 ? 'UGX ${ugx(amount)}' : 'Not sent',
                '$label · Nothing owed${ref == null || ref.isEmpty ? '' : ' · $ref'}',
              ),
              const SizedBox(height: 10),
              Text(
                'Your transfer did not go through, so you owe nothing and your level stays the same. '
                'Message our admin team to check or retry the payout, or request a new loan now.',
                style: lwText(13, color: _soft(context), height: 1.35),
              ),
            ],
          ),
          actions: [
            if (widget.onPerson != null) ('Contact admin', widget.onPerson!),
            if (widget.onBorrowAgain != null) ('Request again', widget.onBorrowAgain!),
            ('Back', _restart),
          ],
        );
    }
  }

  void _limit() {
    final f = widget.facts;
    _say(
      'My limit',
      _factCard('Your borrowing limit', 'UGX ${ugx(f.limit)}', 'Current level: Level ${f.level}'),
      actions: [('Back', _restart), ('See my level', widget.onSeeLevel)],
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final screenW = MediaQuery.sizeOf(context).width;
    final bubbleMaxW = screenW >= 600
        ? math.min(screenW * 0.78, 440.0)
        : (screenW < 360 ? screenW - 96 : 265.0);
    Widget avatar() => const LwBrandAvatar(size: 30);
    Widget message(_Msg m, int i) {
      if (m.mine) {
        final mineBubble = Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
          decoration: BoxDecoration(
            color: context.c(0xF0E6F5),
            borderRadius: const BorderRadius.only(
              topLeft: Radius.circular(20),
              topRight: Radius.circular(20),
              bottomLeft: Radius.circular(20),
              bottomRight: Radius.circular(6),
            ),
          ),
          child: Text(m.text!,
              style: lwText(14, weight: FontWeight.w500, color: _ink(context), height: 1.35)),
        );
        return Padding(
          padding: const EdgeInsets.only(top: 16),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Flexible(
                child: screenW >= 600
                    ? ConstrainedBox(
                        constraints: BoxConstraints(maxWidth: bubbleMaxW),
                        child: mineBubble,
                      )
                    : mineBubble,
              ),
              const SizedBox(width: 8),
              LwPersonAvatar(image: widget.userAvatar, name: widget.userName, size: 28),
            ],
          ),
        );
      }
      return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (i > 0)
              Padding(
                padding: const EdgeInsets.only(left: 44, bottom: 5),
                child: Text('LendWise',
                    style: lwText(11, weight: FontWeight.w600, color: context.c(0x706775))),
              ),
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                avatar(),
                const SizedBox(width: 10),
                Flexible(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: bubbleMaxW),
                    child: Container(
                      padding: const EdgeInsets.fromLTRB(13, 11, 12, 13),
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(23),
                          topRight: Radius.circular(23),
                          bottomLeft: Radius.circular(12),
                          bottomRight: Radius.circular(23),
                        ),
                      ),
                      child: m.child,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: context.c(0xF5F4F5),
      body: SafeArea(
        child: Column(
          children: [
            _Header(
              title: 'Support Assistant',
              subtitle: 'LendWise automated support',
              onBack: widget.onBack,
              onSearch: widget.onTopics,
            ),
            Expanded(
              child: Stack(
                children: [
                  Positioned.fill(
                    child: ListView(
                controller: _scroll,
                padding: const EdgeInsets.fromLTRB(18, 8, 18, 76),
                children: [
                  Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                      decoration: BoxDecoration(
                        color: context.c(0xEBE8EC),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text('Today',
                          style: lwText(11, weight: FontWeight.w500, color: _soft(context))),
                    ),
                  ),
                  for (final (i, m) in _msgs.indexed)
                    TweenAnimationBuilder<double>(
                      key: ValueKey(i),
                      tween: Tween(begin: 0, end: 1),
                      duration: const Duration(milliseconds: 260),
                      curve: Curves.easeOutCubic,
                      builder: (_, v, child) => Opacity(
                        opacity: v,
                        child: Transform.translate(
                            offset: Offset(0, 12 * (1 - v)), child: child),
                      ),
                      child: message(m, i),
                    ),
                ],
              ),
                  ),
                  if (widget.onPerson != null &&
                      MediaQuery.viewInsetsOf(context).bottom == 0)
                    Positioned(
                      right: 16,
                      bottom: 12,
                      child: _TalkToPerson(onTap: widget.onPerson!),
                    ),
                ],
              ),
            ),
            _TopicChips(chips: [
              ('Borrowing', () => _choose(_Topic.borrowing)),
              ('Repaying', () => _choose(_Topic.repaying)),
              ('My limit', _limit),
              ('My level', () => _choose(_Topic.level)),
            ]),
            if (_actions != null)
              Padding(
                padding: EdgeInsets.fromLTRB(
                  screenW < 360 ? 18 : 58,
                  0,
                  screenW < 360 ? 18 : 58,
                  16,
                ),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 49),
                  padding: const EdgeInsets.all(5),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(25),
                  ),
                  child: Row(
                    children: [
                      for (final (i, (label, onTap)) in _actions!.indexed) ...[
                        if (i > 0) const SizedBox(width: 5),
                        Expanded(
                          flex: i == 0 ? 83 : 176,
                          child: LwPressable(
                            onTap: onTap,
                            child: Container(
                              constraints: const BoxConstraints(minHeight: 39),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: i == 0 && _actions!.length > 1
                                    ? _chip(context)
                                    : LwColors.yellow,
                                borderRadius: BorderRadius.circular(20),
                              ),
                              alignment: Alignment.center,
                              child: Text(label,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: lwText(i == 0 ? 13 : 14,
                                      weight: i == 0 ? FontWeight.w500 : FontWeight.w700,
                                      color: i == 0 && _actions!.length > 1
                                          ? _ink(context)
                                          : const Color(0xFF201923))),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
              child: Row(
                children: [
                  Semantics(
                    button: true,
                    label: 'Support options',
                    child: LwPressable(
                      onTap: widget.onTopics,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: LwSvg('help_menu', width: 20, height: 20, color: _ink(context)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 48),
                      padding: const EdgeInsets.fromLTRB(16, 4, 4, 4),
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(24),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _input,
                              textInputAction: TextInputAction.send,
                              onSubmitted: _send,
                              style: lwText(14, color: _ink(context)),
                              cursorColor: _ink(context),
                              decoration: InputDecoration(
                                isCollapsed: true,
                                border: InputBorder.none,
                                hintText: 'Ask something…',
                                hintStyle: lwText(14, color: _soft(context)),
                              ),
                            ),
                          ),
                          GestureDetector(
                            onTap: () => _send(_input.text),
                            child: Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                  color: _chip(context), shape: BoxShape.circle),
                              alignment: Alignment.center,
                              child: LwSvg('help_send',
                                  width: 20, height: 20, color: _ink(context)),
                            ),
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

  bool _thinking = false;

  Future<void> _send(String text) async {
    final t = text.trim();
    if (t.isEmpty || _thinking) return;
    _input.clear();
    final ask = widget.ask;
    if (ask == null) {
      widget.onAsk(t);
      return;
    }
    setState(() {
      _thinking = true;
      _actions = null;
      _msgs
        ..add(_Msg.mine(t))
        ..add(_Msg.assistant(LwDots(color: _soft(context))));
    });
    _toEnd();
    Widget reply;
    try {
      final a = await ask(t);
      reply = Builder(
        builder: (context) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(a.text, style: lwText(14, color: _ink(context), height: 1.35)),
            if (a.actions.isNotEmpty) ...[
              const SizedBox(height: 10),
              _pills([
                for (final x in a.actions)
                  (
                    x.label,
                    () => switch (x.kind) {
                          'open_ticket' => widget.onPerson?.call(),
                          'open_screen' => widget.onRoute?.call(x.value),
                          _ => _send(x.value.isEmpty ? x.label : x.value),
                        },
                  ),
              ]),
            ],
          ],
        ),
      );
    } catch (e) {
      reply = Builder(
        builder: (context) => Text('$e', style: lwText(14, color: _ink(context), height: 1.35)),
      );
    }
    if (!mounted) return;
    setState(() {
      _thinking = false;
      _msgs[_msgs.length - 1] = _Msg.assistant(reply);
      if (widget.onPerson != null) _actions = [('Talk to a person', widget.onPerson!)];
    });
    _toEnd();
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) {
          _scroll.animateTo(_scroll.position.maxScrollExtent,
              duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic);
        }
      });
}

/// S3 "Support topics".
class SupportTopicsScreen extends StatelessWidget {
  const SupportTopicsScreen({super.key, required this.onBack, required this.onTopic});

  final VoidCallback onBack;

  /// "borrowing", "repaying" or "level".
  final ValueChanged<String> onTopic;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String key) => Padding(
          padding: const EdgeInsets.only(bottom: 7),
          child: LwPressable(
            onTap: () => onTopic(key),
            child: Container(
              constraints: const BoxConstraints(minHeight: 34),
              padding: const EdgeInsets.fromLTRB(12, 7, 5, 7),
              decoration: BoxDecoration(
                color: _chip(context),
                borderRadius: BorderRadius.circular(11),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(label,
                        style: lwText(13, weight: FontWeight.w500, color: _ink(context))),
                  ),
                  LwSvg('help_next', width: 20, height: 20, color: _soft(context)),
                ],
              ),
            ),
          ),
        );
    return Scaffold(
      backgroundColor: context.c(0xF5F4F5),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(title: 'Support topics', onBack: onBack),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 21, 20, 24),
                children: [
                  Text('What do you need help with?',
                      style: lwText(17, weight: FontWeight.w700, color: _ink(context))),
                  const SizedBox(height: 20),
                  Container(
                    padding: const EdgeInsets.fromLTRB(12, 10, 12, 5),
                    decoration: BoxDecoration(
                      color: context.lw.surface,
                      borderRadius: BorderRadius.circular(22),
                    ),
                    child: Column(
                      children: [
                        row('Borrowing', 'borrowing'),
                        row('Repaying', 'repaying'),
                        row('My level', 'level'),
                      ],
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

/// The assistant's answer: text plus suggested next steps.
class AssistantAnswer {
  const AssistantAnswer(this.text, [this.actions = const []]);

  final String text;

  /// (kind, label, value): kind is open_ticket, open_screen or choose_topic.
  final List<({String kind, String label, String value})> actions;
}


/// "Talk to a real person": a floating pill with a support photo and an online dot.
class _TalkToPerson extends StatelessWidget {
  const _TalkToPerson({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: 'Talk to a real person',
        child: LwPressable(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.fromLTRB(5, 5, 16, 5),
            decoration: BoxDecoration(
              color: const Color(0xFF261633),
              borderRadius: BorderRadius.circular(28),
              boxShadow: const [
                BoxShadow(color: Color(0x33261633), blurRadius: 16, offset: Offset(0, 6)),
              ],
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Stack(
                  clipBehavior: Clip.none,
                  children: [
                    const CircleAvatar(
                      radius: 18,
                      backgroundImage: AssetImage('assets/figma/k0_face.jpg'),
                    ),
                    Positioned(
                      right: -1,
                      bottom: -1,
                      child: Container(
                        width: 11,
                        height: 11,
                        decoration: BoxDecoration(
                          color: const Color(0xFF34C759),
                          shape: BoxShape.circle,
                          border: Border.all(color: const Color(0xFF261633), width: 2),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(width: 10),
                Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Talk to a real person',
                        style: lwText(13, weight: FontWeight.w700, color: Colors.white, height: 1.2)),
                    Text('Our team replies here',
                        style: lwText(11, color: const Color(0xFFDCB0F4), height: 1.2)),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
}

/// Quick topics above the message box, one tap away at any point in the chat.
class _TopicChips extends StatelessWidget {
  const _TopicChips({required this.chips});

  final List<(String, VoidCallback)> chips;

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.centerLeft,
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
          child: Row(
            children: [
              for (final (label, onTap) in chips)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: LwPressable(
                    onTap: onTap,
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 36),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 7,
                      ),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: context.lw.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: context.c(0xE4DCE8)),
                      ),
                      child: Text(label,
                          style: lwText(13, weight: FontWeight.w600, color: _ink(context))),
                    ),
                  ),
                ),
            ],
          ),
        ),
      );
}
