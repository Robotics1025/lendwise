import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/config/support_contacts.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/validation/form_rules.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';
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

/// One entry in the assistant's chat.
typedef _Line = ({
  bool mine,
  String text,
  DateTime at,
  List<_Choice> choices,
  bool chips, // short answers as chips; otherwise a list of rows
  List<(String, String)>
  summary, // label, value: shown in an "Is this correct?" box
});

typedef _Choice = ({
  IconData? icon,
  String label,
  VoidCallback onTap,
  Key? key,
});

enum _Stage { hello, topic, answer, describe, confirm, sending, done }

/// A support chat in the usual pattern: the borrower says hello, the assistant greets them and
/// offers topics, gives a quick answer where one exists, takes the issue, shows it back for
/// confirmation, then opens a request. Runs in the app; only the confirmed issue is sent.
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
  String? _issue;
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
          0,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _clearChoices() {
    for (var i = 0; i < _lines.length; i++) {
      final l = _lines[i];
      _lines[i] = (
        mine: l.mine,
        text: l.text,
        at: l.at,
        choices: const [],
        chips: l.chips,
        summary: l.summary,
      );
    }
  }

  void _me(String text) {
    setState(() {
      _clearChoices();
      _lines.add((
        mine: true,
        text: text,
        at: DateTime.now(),
        choices: const [],
        chips: false,
        summary: const [],
      ));
    });
    _toEnd();
  }

  /// Shows "typing…", then the assistant's message.
  Future<void> _say(
    String text, {
    List<_Choice> choices = const [],
    bool chips = false,
    List<(String, String)> summary = const [],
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
        chips: chips,
        summary: summary,
      ));
    });
    _toEnd();
  }

  Future<void> _offerTopics(String text) async {
    _stage = _Stage.topic;
    await _say(
      text,
      choices: [
        for (final (index, topic) in assistantTopics.indexed)
          (
            icon: topic.$3,
            label: topic.$2,
            onTap: () => _pickTopic(index),
            key: ValueKey('topic-$index'),
          ),
      ],
    );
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
      '$answer\n\nDid this answer your question?',
      chips: true,
      choices: [
        (
          icon: null,
          label: 'Yes, thanks',
          key: const ValueKey('answer-helped'),
          onTap: () async {
            if (_stage != _Stage.answer) return;
            _me('Yes, thanks');
            await _offerTopics('Great! Anything else I can help with?');
          },
        ),
        (
          icon: null,
          label: 'Talk to someone',
          key: const ValueKey('answer-person'),
          onTap: () async {
            if (_stage != _Stage.answer) return;
            _me('Talk to someone');
            await _askIssue();
          },
        ),
      ],
    );
  }

  Future<void> _askIssue() async {
    _stage = _Stage.describe;
    await _say(
      'What happened? Include the amount, the date and the phone number you used.',
    );
  }

  Future<void> _showSummary(String issue) async {
    _issue = issue;
    _stage = _Stage.confirm;
    final topic = assistantTopics[_topic!];
    await _say(
      'Is this correct?',
      summary: [
        ('Topic', topic.$2),
        ('Issue', issue),
        ('Reply to', 'This chat and a notification'),
      ],
    );
  }

  void _cancel() {
    if (_stage != _Stage.confirm) return;
    _me('Cancel');
    _issue = null;
    _askIssue();
  }

  Future<void> _send() async {
    final text = _message.text.trim();
    if (text.isEmpty || _typing) return;
    switch (_stage) {
      case _Stage.hello:
        _message.clear();
        _me(text);
        await _offerTopics(
          'Hello$_firstName 👋 How are you? How can I help you today?',
        );
      case _Stage.topic || _Stage.answer:
        _message.clear();
        _me(text);
        await _say('Please pick one of the options above so I can help you.');
      case _Stage.describe:
        _message.clear();
        _me(text);
        await _showSummary(text);
      case _Stage.confirm || _Stage.sending || _Stage.done:
        break;
    }
  }

  Future<void> _confirm() async {
    if (_stage != _Stage.confirm || _issue == null) return;
    _me('Confirm');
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
        body: {'category': topic.$1, 'subject': topic.$4, 'message': _issue},
      );
      final id = '${(ticket as Map)['id']}';
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.done;
      await _say(
        'Done. Request ${ticket['reference']} is open. An agent will reply here, '
        'and we will notify you.',
      );
      await Future<void>.delayed(widget.typing);
      if (mounted) widget.onTicket(id);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.confirm;
      await _say('Sorry, that did not go through: ${error.message}');
    } catch (_) {
      if (!mounted) return;
      setState(() => _typing = false);
      _stage = _Stage.confirm;
      await _say(
        'Sorry, that did not go through. Check your connection and confirm again.',
      );
    }
  }

  Color get _grey =>
      context.isDark ? context.lw.surface : const Color(0xFFF1F2F4);

  Widget _avatar() => Container(
    width: 30,
    height: 30,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: context.lw.brandMint.withValues(alpha: 0.22),
      shape: BoxShape.circle,
    ),
    child: const LendwiseMark(size: 15),
  );

  Widget _bubble(_Line line) {
    final lw = context.lw;
    final width = MediaQuery.sizeOf(context).width;
    final body = Container(
      padding: const EdgeInsets.fromLTRB(14, 11, 14, 11),
      decoration: BoxDecoration(
        color: line.mine
            ? (context.isDark ? lw.surfaceRaised : Colors.white)
            : (context.isDark ? lw.surfaceRaised : Colors.white),
        borderRadius: BorderRadius.circular(18),
        border: line.mine
            ? Border.all(color: lw.brandMint.withValues(alpha: 0.6))
            : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            line.text,
            style: TextStyle(color: lw.text, fontSize: 15, height: 1.4),
          ),
          if (line.summary.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _grey,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (final (label, value) in line.summary)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      child: Text.rich(
                        TextSpan(
                          children: [
                            TextSpan(
                              text: '$label: ',
                              style: TextStyle(color: lw.textMuted),
                            ),
                            TextSpan(
                              text: value,
                              style: TextStyle(
                                color: lw.text,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                        style: const TextStyle(fontSize: 14, height: 1.35),
                      ),
                    ),
                ],
              ),
            ),
          ],
          if (line.choices.isNotEmpty) ...[
            const SizedBox(height: 10),
            if (line.chips)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final choice in line.choices)
                    Material(
                      key: choice.key,
                      color: _grey,
                      shape: const StadiumBorder(),
                      child: InkWell(
                        customBorder: const StadiumBorder(),
                        onTap: choice.onTap,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 9,
                          ),
                          child: Text(
                            choice.label,
                            style: TextStyle(
                              color: lw.text,
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              )
            else
              for (final choice in line.choices)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Material(
                    key: choice.key,
                    color: _grey,
                    borderRadius: BorderRadius.circular(12),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: choice.onTap,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 11,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (choice.icon != null) ...[
                              Icon(
                                choice.icon,
                                size: 17,
                                color: lw.brandGreenText,
                              ),
                              const SizedBox(width: 10),
                            ],
                            Flexible(
                              child: Text(
                                choice.label,
                                style: TextStyle(
                                  color: lw.text,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Icon(
                              LucideIcons400.chevronRight,
                              size: 16,
                              color: lw.textMuted,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
          ],
        ],
      ),
    );
    if (line.mine) {
      return Align(
        alignment: Alignment.centerRight,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: width * 0.72),
            child: body,
          ),
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          _avatar(),
          const SizedBox(width: 8),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(left: 4, bottom: 4),
                  child: Text(
                    'Assistant',
                    style: TextStyle(color: lw.textMuted, fontSize: 11),
                  ),
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: width * 0.74),
                  child: body,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _typingBubble() => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        _avatar(),
        const SizedBox(width: 8),
        Container(
          key: const ValueKey('assistant-typing'),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          decoration: BoxDecoration(
            color: context.isDark ? context.lw.surfaceRaised : Colors.white,
            borderRadius: BorderRadius.circular(18),
          ),
          child: const _TypingDots(),
        ),
      ],
    ),
  );

  /// Shown until the borrower says hello.
  Widget _intro() {
    final lw = context.lw;
    return Padding(
      padding: const EdgeInsets.fromLTRB(28, 48, 28, 12),
      child: Column(
        children: [
          Container(
            width: 68,
            height: 68,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: lw.brandMint.withValues(alpha: 0.22),
              shape: BoxShape.circle,
            ),
            child: const LendwiseMark(size: 32),
          ),
          const SizedBox(height: 14),
          Text(
            'How can we help?',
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

  /// Cancel and Confirm as one floating pill, like a segmented control.
  Widget _confirmBar() {
    final lw = context.lw;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      padding: const EdgeInsets.all(5),
      decoration: BoxDecoration(
        color: context.isDark ? lw.surfaceRaised : Colors.white,
        borderRadius: BorderRadius.circular(30),
        boxShadow: softShadow(context),
      ),
      child: Row(
        children: [
          Expanded(
            child: TextButton(
              key: const ValueKey('assistant-cancel'),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 13),
                shape: const StadiumBorder(),
              ),
              onPressed: _cancel,
              child: Text(
                'Cancel',
                style: TextStyle(color: lw.text, fontSize: 16),
              ),
            ),
          ),
          Expanded(
            child: FilledButton(
              key: const ValueKey('assistant-confirm'),
              style: FilledButton.styleFrom(
                backgroundColor: lw.brandMint,
                foregroundColor: lw.brandNavy,
                padding: const EdgeInsets.symmetric(vertical: 13),
                shape: const StadiumBorder(),
                textStyle: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              onPressed: _confirm,
              child: const Text('Confirm'),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final background = context.isDark ? lw.surface : const Color(0xFFF1F2F4);
    final canType =
        !_typing &&
        (_stage == _Stage.hello ||
            _stage == _Stage.describe ||
            _stage == _Stage.topic ||
            _stage == _Stage.answer);
    return Scaffold(
      backgroundColor: background,
      appBar: AppBar(
        backgroundColor: background,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        centerTitle: true,
        leading: IconButton(
          tooltip: 'Past conversations',
          icon: Icon(LucideIcons400.history, color: lw.text),
          onPressed: () => context.push('/support/history'),
        ),
        title: Column(
          children: [
            Text(
              'Support Assistant',
              style: TextStyle(
                color: lw.text,
                fontSize: 17,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(
              _typing ? 'typing…' : 'LendWise',
              style: TextStyle(
                color: _typing ? lw.brandGreenText : lw.textMuted,
                fontSize: 12,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Call support',
            icon: Icon(LucideIcons400.phone, color: lw.text),
            onPressed: () => openOrExplain(context, SupportContacts.callUri),
          ),
          const SizedBox(width: 6),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              // Reversed, as chats are: the newest message is always at the bottom.
              child: _lines.isEmpty && !_typing
                  ? Center(child: SingleChildScrollView(child: _intro()))
                  : ListView(
                      controller: _scroll,
                      reverse: true,
                      padding: const EdgeInsets.fromLTRB(14, 4, 14, 12),
                      children: [
                        for (final widget in [
                          if (_lines.isEmpty)
                            _intro()
                          else
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              child: Center(
                                child: Text(
                                  shortDate(DateTime.now().toIso8601String()),
                                  style: TextStyle(
                                    color: lw.textMuted,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            ),
                          for (final line in _lines) _bubble(line),
                          if (_typing) _typingBubble(),
                        ].reversed)
                          widget,
                      ],
                    ),
            ),
            if (_stage == _Stage.confirm && !_typing) _confirmBar(),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const ValueKey('assistant-input'),
                      controller: _message,
                      inputFormatters: const [
                        CodePointLimitFormatter(messageMaxLength),
                      ],
                      buildCounter: (
                        context, {
                        required currentLength,
                        required maxLength,
                        required isFocused,
                      }) => messageCounter(context, _message.text),
                      enabled: canType,
                      minLines: 1,
                      maxLines: 5,
                      textCapitalization: TextCapitalization.sentences,
                      onSubmitted: (_) => _send(),
                      style: TextStyle(color: lw.text),
                      decoration: InputDecoration(
                        hintText: switch (_stage) {
                          _Stage.describe => 'Describe what happened',
                          _Stage.confirm => 'Confirm or cancel above',
                          _ => 'Ask something',
                        },
                        filled: true,
                        fillColor: context.isDark
                            ? lw.surfaceRaised
                            : Colors.white,
                        contentPadding: const EdgeInsets.fromLTRB(
                          20,
                          14,
                          8,
                          14,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(28),
                          borderSide: BorderSide.none,
                        ),
                        suffixIcon: Padding(
                          padding: const EdgeInsets.all(6),
                          child: IconButton.filled(
                            key: const ValueKey('assistant-send'),
                            tooltip: 'Send',
                            style: IconButton.styleFrom(
                              backgroundColor: lw.brandMint,
                              foregroundColor: lw.brandNavy,
                              disabledBackgroundColor: lw.surfaceRaised,
                            ),
                            onPressed: canType ? _send : null,
                            icon: const Icon(LucideIcons400.arrowUp, size: 20),
                          ),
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
