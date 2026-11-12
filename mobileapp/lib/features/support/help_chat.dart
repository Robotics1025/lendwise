import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/config/support_contacts.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import 'support_screens.dart';

/// Topics the assistant offers: API category, label, icon, the subject a ticket gets, and a
/// quick answer to try first (null when only a person can help).
const assistantTopics = [
  (
    'loan',
    'My loan',
    LucideIcons400.wallet,
    'Question about my loan',
    'Your loan, its balance and every payment date are under My loans. The offer you accepted shows the exact total and fees.',
  ),
  (
    'repayment',
    'Repaying',
    LucideIcons400.arrowUpRight,
    'Repayment problem',
    'Tap Repay on Home, choose how much and how to pay, then approve the request on your phone with your PIN. A repayment can take a few minutes to show.',
  ),
  (
    'payout',
    'Money not received',
    LucideIcons400.arrowDownLeft,
    'Money not received',
    'Payouts usually arrive within minutes. You owe nothing until the money reaches you, and the app tells you if it could not be sent.',
  ),
  ('account', 'My account', LucideIcons400.userRound, 'Account question', null),
  (
    'id_check',
    'ID check',
    LucideIcons400.idCard,
    'ID check',
    'ID checks usually finish within a day. If we could not read your photos, Home shows Fix now so you can upload clear ones.',
  ),
  (
    'other',
    'Technical problem',
    LucideIcons400.smartphone,
    'Technical problem',
    null,
  ),
  (
    'other',
    'Something else',
    LucideIcons400.messageCircle,
    'Help request',
    null,
  ),
];

/// The Help tab: one chat. An open conversation shows straight away; otherwise the assistant
/// asks what the issue is and opens a request with our team.
class SupportTab extends StatefulWidget {
  final AppState appState;
  const SupportTab({super.key, required this.appState});

  @override
  State<SupportTab> createState() => _SupportTabState();
}

class _SupportTabState extends State<SupportTab> {
  String? _openTicket;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await widget.appState.api.request(
        'GET',
        '/v1/me/support/tickets',
      );
      final open = ((data as Map)['items'] as List)
          .cast<Map<String, dynamic>>()
          .where((ticket) => ticket['status'] != 'closed')
          .firstOrNull;
      if (mounted) {
        setState(() {
          _openTicket = open?['id'] as String?;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    final open = _openTicket;
    if (open != null) {
      return TicketChatScreen(
        key: ValueKey(open),
        appState: widget.appState,
        ticketId: open,
        embedded: true,
        onClosed: () => setState(() => _openTicket = null),
      );
    }
    return AssistantChat(
      appState: widget.appState,
      onTicket: (id) => setState(() => _openTicket = id),
    );
  }
}

/// One entry in the assistant's chat: a message, or a list of choices from the assistant.
typedef _Line = ({
  bool mine,
  String text,
  DateTime at,
  List<_Choice> choices,
  String? choicesTitle,
});

typedef _Choice = ({IconData icon, String label, VoidCallback onTap, Key? key});

enum _Stage { hello, topic, answer, describe, sending, done }

/// A support chat that follows the usual pattern: the borrower says hello, the assistant
/// greets them and offers topics as a list, gives a quick answer where one exists, then takes
/// the issue and opens a request. Runs in the app; only the issue is sent to the server.
class AssistantChat extends StatefulWidget {
  final AppState appState;
  final ValueChanged<String> onTicket;
  final Duration typing;
  const AssistantChat({
    super.key,
    required this.appState,
    required this.onTicket,
    this.typing = const Duration(milliseconds: 900),
  });

  @override
  State<AssistantChat> createState() => _AssistantChatState();
}

class _AssistantChatState extends State<AssistantChat> {
  final _message = TextEditingController();
  final _scroll = ScrollController();
  final List<_Line> _lines = [];
  _Stage _stage = _Stage.hello;
  int? _topic;
  bool _typing = false;

  @override
  void dispose() {
    _message.dispose();
    _scroll.dispose();
    super.dispose();
  }

  String get _firstName {
    final name = widget.appState.currentUser.fullName.trim();
    if (name.isEmpty || name == 'Welcome') return '';
    final first = name.split(' ').first;
    return ' ${first[0].toUpperCase()}${first.substring(1).toLowerCase()}';
  }

  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(
          _scroll.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _me(String text) {
    setState(() {
      // Choices belong only to the latest question.
      for (var i = 0; i < _lines.length; i++) {
        final l = _lines[i];
        _lines[i] = (
          mine: l.mine,
          text: l.text,
          at: l.at,
          choices: const [],
          choicesTitle: null,
        );
      }
      _lines.add((
        mine: true,
        text: text,
        at: DateTime.now(),
        choices: const [],
        choicesTitle: null,
      ));
    });
    _toEnd();
  }

  /// Shows "typing…", then the assistant's message.
  Future<void> _say(
    String text, {
    List<_Choice> choices = const [],
    String? choicesTitle,
  }) async {
    setState(() => _typing = true);
    _toEnd();
    await Future<void>.delayed(widget.typing);
    if (!mounted) return;
    setState(() {
      _typing = false;
      _lines.add((
        mine: false,
        text: text,
        at: DateTime.now(),
        choices: choices,
        choicesTitle: choicesTitle,
      ));
    });
    _toEnd();
  }

  List<_Choice> get _topicChoices => [
    for (final (index, topic) in assistantTopics.indexed)
      (
        icon: topic.$3,
        label: topic.$2,
        onTap: () => _pickTopic(index),
        key: ValueKey('topic-$index'),
      ),
  ];

  Future<void> _offerTopics(String text) async {
    _stage = _Stage.topic;
    await _say(text, choices: _topicChoices, choicesTitle: 'Choose a topic');
  }

  Future<void> _pickTopic(int index) async {
    if (_stage != _Stage.topic) return;
    final topic = assistantTopics[index];
    _topic = index;
    _me(topic.$2);
    final answer = topic.$5;
    if (answer == null) return _askIssue();
    _stage = _Stage.answer;
    await _say(
      answer,
      choicesTitle: 'Did this answer your question?',
      choices: [
        (
          icon: LucideIcons400.circleCheck,
          label: 'Yes, that solved it',
          key: const ValueKey('answer-helped'),
          onTap: () async {
            if (_stage != _Stage.answer) return;
            _me('Yes, that solved it');
            await _offerTopics(
              'Great! Is there anything else I can help you with?',
            );
          },
        ),
        (
          icon: LucideIcons400.headset,
          label: 'No, I need to talk to someone',
          key: const ValueKey('answer-person'),
          onTap: () async {
            if (_stage != _Stage.answer) return;
            _me('No, I need to talk to someone');
            await _askIssue();
          },
        ),
      ],
    );
  }

  Future<void> _askIssue() async {
    _stage = _Stage.describe;
    await _say(
      'Please describe your issue. Include the amount, the date and the phone number '
      'you used, so our team can help quickly.',
    );
  }

  Future<void> _send() async {
    final text = _message.text.trim();
    if (text.isEmpty || _typing || _stage == _Stage.sending) return;
    _message.clear();
    _me(text);
    switch (_stage) {
      case _Stage.hello:
        await _offerTopics(
          'Hello$_firstName 👋 Welcome to LendWise Support. How are you? '
          'How can I help you today?',
        );
      case _Stage.topic || _Stage.answer:
        await _say('Please pick one of the options above so I can help you.');
      case _Stage.describe:
        await _openRequest(text);
      case _Stage.sending || _Stage.done:
        break;
    }
  }

  Future<void> _openRequest(String text) async {
    final topic = assistantTopics[_topic!];
    setState(() {
      _stage = _Stage.sending;
      _typing = true;
    });
    try {
      final ticket = await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets',
        idempotent: true,
        body: {'category': topic.$1, 'subject': topic.$4, 'message': text},
      );
      final id = '${(ticket as Map)['id']}';
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.done;
      await _say(
        'Thank you. Your request ${ticket['reference']} is open and an agent will '
        'reply in this chat. We will also notify you.',
      );
      await Future<void>.delayed(widget.typing);
      if (mounted) widget.onTicket(id);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.describe;
      await _say('Sorry, that did not go through: ${error.message}');
    } catch (_) {
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.describe;
      await _say(
        'Sorry, that did not go through. Check your connection and send it again.',
      );
    }
  }

  Widget _bubble(_Line line) {
    final lw = context.lw;
    final background = line.mine
        ? (context.isDark ? const Color(0xFF1C4A35) : const Color(0xFFD7F5E3))
        : (context.isDark ? lw.surfaceRaised : Colors.white);
    final time =
        '${line.at.hour.toString().padLeft(2, '0')}:${line.at.minute.toString().padLeft(2, '0')}';
    return Align(
      alignment: line.mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.8,
        ),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 5),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(18),
              topRight: const Radius.circular(18),
              bottomLeft: Radius.circular(line.mine ? 18 : 6),
              bottomRight: Radius.circular(line.mine ? 6 : 18),
            ),
            boxShadow: line.mine ? null : softShadow(context),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
                child: Text(
                  line.text,
                  style: TextStyle(color: lw.text, fontSize: 15, height: 1.4),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Text(
                  time,
                  textAlign: line.mine ? TextAlign.right : TextAlign.left,
                  style: TextStyle(color: lw.textMuted, fontSize: 11),
                ),
              ),
              if (line.choices.isNotEmpty) ...[
                Divider(height: 1, color: lw.surfaceRaised),
                if (line.choicesTitle != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Text(
                      line.choicesTitle!.toUpperCase(),
                      style: TextStyle(
                        color: lw.textMuted,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                      ),
                    ),
                  ),
                for (final (index, choice) in line.choices.indexed) ...[
                  if (index > 0)
                    Divider(height: 1, indent: 52, color: lw.surfaceRaised),
                  InkWell(
                    key: choice.key,
                    onTap: choice.onTap,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 13,
                      ),
                      child: Row(
                        children: [
                          Icon(choice.icon, size: 20, color: lw.brandGreenText),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Text(
                              choice.label,
                              style: TextStyle(
                                color: lw.text,
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          Icon(
                            LucideIcons400.chevronRight,
                            size: 18,
                            color: lw.textMuted,
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 4),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _typingBubble() => Align(
    alignment: Alignment.centerLeft,
    child: Container(
      key: const ValueKey('assistant-typing'),
      margin: const EdgeInsets.symmetric(vertical: 5),
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      decoration: BoxDecoration(
        color: context.isDark ? context.lw.surfaceRaised : Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: softShadow(context),
      ),
      child: const _TypingDots(),
    ),
  );

  /// Shown until the borrower says hello, like a fresh conversation.
  Widget _intro() {
    final lw = context.lw;
    return Padding(
      padding: const EdgeInsets.fromLTRB(28, 40, 28, 12),
      child: Column(
        children: [
          Container(
            width: 72,
            height: 72,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: lw.brandMint.withValues(alpha: 0.22),
              borderRadius: BorderRadius.circular(22),
            ),
            child: const LendwiseMark(size: 36),
          ),
          const SizedBox(height: 14),
          Text(
            'LendWise Support',
            style: TextStyle(
              color: lw.text,
              fontSize: 19,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Say hello to start. Our team is available ${SupportContacts.hours}.',
            textAlign: TextAlign.center,
            style: TextStyle(color: lw.textMuted, fontSize: 14, height: 1.4),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final background = context.isDark ? lw.surface : const Color(0xFFF6F4EF);
    final canType =
        _stage == _Stage.hello ||
        _stage == _Stage.describe ||
        _stage == _Stage.topic ||
        _stage == _Stage.answer;
    return Scaffold(
      backgroundColor: background,
      appBar: AppBar(
        backgroundColor: background,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: lw.brandMint.withValues(alpha: 0.22),
                borderRadius: BorderRadius.circular(13),
              ),
              child: const LendwiseMark(size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'LendWise Support',
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: lw.text,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    _typing ? 'typing…' : 'Online',
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: _typing ? lw.brandGreenText : lw.textMuted,
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Past conversations',
            icon: Icon(LucideIcons400.history, color: lw.text),
            onPressed: () => context.push('/support/history'),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: IconButton.filled(
              tooltip: 'Call support',
              style: IconButton.styleFrom(
                backgroundColor: lw.brandMint,
                foregroundColor: lw.brandNavy,
              ),
              onPressed: () => openOrExplain(context, SupportContacts.callUri),
              icon: const Icon(LucideIcons400.phone, size: 20),
            ),
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Divider(height: 1, color: lw.surfaceRaised),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                controller: _scroll,
                padding: const EdgeInsets.fromLTRB(14, 8, 14, 16),
                children: [
                  if (_lines.isEmpty) _intro(),
                  if (_lines.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Center(
                        child: Text(
                          'TODAY',
                          style: TextStyle(
                            color: lw.textMuted,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            letterSpacing: 0.6,
                          ),
                        ),
                      ),
                    ),
                  for (final line in _lines) _bubble(line),
                  if (_typing) _typingBubble(),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
              decoration: BoxDecoration(
                color: context.isDark ? lw.surfaceRaised : Colors.white,
                border: Border(top: BorderSide(color: lw.surfaceRaised)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      key: const ValueKey('assistant-input'),
                      controller: _message,
                      enabled: canType,
                      minLines: 1,
                      maxLines: 5,
                      textCapitalization: TextCapitalization.sentences,
                      onSubmitted: (_) => _send(),
                      style: TextStyle(color: lw.text),
                      decoration: InputDecoration(
                        hintText: switch (_stage) {
                          _Stage.hello => 'Type a message…',
                          _Stage.describe => 'Describe your issue…',
                          _ => 'Type a message…',
                        },
                        filled: true,
                        fillColor: background,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 12,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 48,
                    height: 48,
                    child: IconButton.filled(
                      key: const ValueKey('assistant-send'),
                      tooltip: 'Send',
                      style: IconButton.styleFrom(
                        backgroundColor: lw.brandMint,
                        foregroundColor: lw.brandNavy,
                      ),
                      onPressed: canType ? _send : null,
                      icon: const Icon(LucideIcons400.sendHorizontal, size: 20),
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

/// Three dots that rise in turn while the assistant is "typing".
class _TypingDots extends StatefulWidget {
  const _TypingDots();

  @override
  State<_TypingDots> createState() => _TypingDotsState();
}

class _TypingDotsState extends State<_TypingDots>
    with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _controller,
    builder: (context, _) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < 3; i++)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 2.5),
            child: Opacity(
              opacity:
                  0.35 +
                  0.65 *
                      (1 - ((_controller.value * 3 - i).abs() % 3).clamp(0, 1)),
              child: Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: context.lw.textMuted,
                  shape: BoxShape.circle,
                ),
              ),
            ),
          ),
      ],
    ),
  );
}
