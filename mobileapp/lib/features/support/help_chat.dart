import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/config/support_contacts.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/assistant_api.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';
import 'support_screens.dart';
import 'reply_text.dart';

/// What a request to our team can be about: API category, then the label shown back to the
/// borrower and the subject the ticket gets.
const ticketTopics = {
  'loan': ('My loan', 'Question about my loan'),
  'repayment': ('Repaying', 'Repayment problem'),
  'payout': ('Money not received', 'Money not received'),
  'account': ('My account', 'Account question'),
  'id_check': ('ID check', 'ID check'),
  'other': ('Something else', 'Help request'),
};

/// The longest message the assistant takes, in Unicode code points.
const assistantMessageLimit = 1000;

final _knownRoutes = [
  RegExp(r'^/dashboard/(home|help|menu|profile)$'),
  RegExp(r'^/(loans|applications|transactions|notifications|invite|legal)$'),
  RegExp(r'^/(loans|applications)/[A-Za-z0-9_-]+$'),
  RegExp(r'^/loans/[A-Za-z0-9_-]+/(repay|overdue|payout-help)$'),
  RegExp(r'^/credit/level$'),
  RegExp(r'^/support/history$'),
  RegExp(r'^/profile/(settings|help|privacy|terms|payment-methods|security)$'),
  RegExp(r'^/loan/choose-amount$'),
];

/// Whether [route] is a screen of this app the assistant may send the borrower to. Anything
/// else it suggests (a web address, a sign-in or staff path) is not offered.
bool isKnownAppRoute(String route) =>
    _knownRoutes.any((known) => known.hasMatch(route));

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
class _Line {
  final bool mine;
  final String text;
  final DateTime at;
  final List<AssistantSource> sources;

  /// Short answers shown as chips, and longer ones as a list of rows. Both go away once
  /// the borrower has moved on.
  List<_Choice> chips;
  List<_Choice> rows;

  /// Label and value, shown in an "Is this correct?" box.
  final List<(String, String)> summary;

  /// The ticket the assistant handed this to.
  final String? ticketId;

  /// Whether this reports a failure, so a newer one replaces it.
  final bool fallback;

  _Line({
    required this.mine,
    required this.text,
    DateTime? at,
    this.sources = const [],
    this.chips = const [],
    this.rows = const [],
    this.summary = const [],
    this.ticketId,
    this.fallback = false,
  }) : at = at ?? DateTime.now();
}

typedef _Choice = ({
  IconData? icon,
  String label,
  VoidCallback onTap,
  Key? key,
});

/// Talking to the assistant, or the steps of a request to our team: say what happened,
/// confirm it, send it.
enum _Stage { chat, describe, confirm, sending }

/// The support chat. The assistant greets the borrower when Help opens and answers from the
/// help articles; every reply can carry sources and next steps. A request to our team is
/// always one tap away: the borrower describes the issue, confirms it, and a ticket opens.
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
  late final _assistant = AssistantApi(widget.appState.api);
  _Stage _stage = _Stage.chat;
  String? _topic; // what the assistant thinks the conversation is about
  String _category = 'other'; // what the request being written is filed under
  String? _issue;
  bool _typing = true;

  @override
  void initState() {
    super.initState();
    _message.addListener(_onTyped);
    _start();
  }

  @override
  void dispose() {
    _message.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onTyped() {
    if (mounted) setState(() {});
  }

  int get _length => _message.text.runes.length;

  bool get _canType =>
      !_typing && (_stage == _Stage.chat || _stage == _Stage.describe);

  bool get _canSend =>
      _canType &&
      _message.text.trim().isNotEmpty &&
      _length <= assistantMessageLimit;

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
    for (final line in _lines) {
      line
        ..chips = const []
        ..rows = const [];
    }
  }

  void _me(String text) {
    setState(() {
      _clearChoices();
      _lines.add(_Line(mine: true, text: text));
    });
    _toEnd();
  }

  /// Shows "typing…", then a message of the app's own (the ticket steps).
  Future<void> _say(
    String text, {
    List<(String, String)> summary = const [],
  }) async {
    setState(() => _typing = true);
    _toEnd();
    await Future<void>.delayed(widget.typing);
    if (!mounted) return;
    setState(() {
      _typing = false;
      _lines.add(_Line(mine: false, text: text, summary: summary));
    });
    _toEnd();
  }

  /// An assistant message as a chat line. Only a [live] one (the latest) keeps its buttons.
  _Line _line(AssistantMessage message, {required bool live}) {
    final actions = live ? message.actions : const <AssistantAction>[];
    return _Line(
      mine: message.mine,
      text: message.text,
      at: message.at,
      sources: message.sources,
      ticketId: message.ticketId,
      chips: [
        for (final action in actions)
          if (action.kind == AssistantAction.chooseTopic)
            (
              icon: null,
              label: action.label,
              key: ValueKey('action-${action.kind}-${action.value}'),
              onTap: () => _chooseTopic(action),
            ),
      ],
      rows: [
        for (final action in actions)
          if (action.kind == AssistantAction.openTicket)
            (
              icon: LucideIcons400.messageCircle,
              label: action.label,
              key: ValueKey('action-${action.kind}-${action.value}'),
              onTap: () => _startTicket(action.label, action.value),
            )
          else if (action.kind == AssistantAction.openScreen &&
              isKnownAppRoute(action.value))
            (
              icon: LucideIcons400.arrowUpRight,
              label: action.label,
              key: ValueKey('action-${action.kind}-${action.value}'),
              onTap: () => _openScreen(action.value),
            ),
      ],
    );
  }

  /// Restores this session's conversation, or starts one: the assistant says hello.
  Future<void> _start() async {
    final state = widget.appState;
    final id = state.assistantConversation;
    if (id != null) {
      try {
        final thread = await _assistant.conversation(id);
        if (!mounted) return;
        if (thread.isNotEmpty) {
          setState(() {
            _typing = false;
            for (final (index, message) in thread.indexed) {
              _lines.add(_line(message, live: index == thread.length - 1));
            }
          });
          _toEnd();
          return;
        }
        state.assistantConversation = null;
      } on ApiException catch (error) {
        if (!mounted) return;
        // Gone on the server: start a new one. Anything else: say so, with a way on.
        if (error.status != 404) return _failed(error);
        state.assistantConversation = null;
      } catch (error) {
        if (!mounted) return;
        return _failed(error);
      }
    }
    await _ask('');
  }

  /// Sends [text] to the assistant and shows its reply. [shown] is the borrower's bubble;
  /// if sending fails it is taken back, and typed text returns to the input.
  Future<void> _ask(String text, {String? shown, bool typed = false}) async {
    final state = widget.appState;
    final mine = shown == null ? null : _Line(mine: true, text: shown);
    setState(() {
      _typing = true;
      if (mine != null) _lines.add(mine);
    });
    _toEnd();
    try {
      final reply = await _assistant.send(
        conversationId: state.assistantConversation,
        text: text,
      );
      state.assistantConversation = reply.conversationId;
      if (!mounted) return;
      setState(() {
        _typing = false;
        _topic = reply.topic ?? _topic;
        _clearChoices();
        _lines.add(_line(reply.message, live: true));
      });
    } catch (error) {
      if (error is ApiException && error.status == 404) {
        state.assistantConversation = null;
      }
      if (!mounted) return;
      _lines.remove(mine);
      if (typed && _message.text.isEmpty) _message.text = text;
      _failed(error);
    }
    _toEnd();
  }

  /// Says plainly what went wrong and offers our team, so the chat never dead-ends.
  void _failed(Object error) {
    final status = error is ApiException ? error.status : null;
    final code = error is ApiException ? error.code : null;
    final text = switch ((status, code)) {
      (429, _) || (_, 'assistant_rate_limited') =>
        'I am getting a lot of messages right now. Wait a minute and send it again, '
            'or talk to our team.',
      (422, _) || (_, 'message_too_long') =>
        'That message is too long for me. Shorten it and send it again, '
            'or talk to our team.',
      (404, _) =>
        'I lost track of our conversation. Send your message again to start afresh, '
            'or talk to our team.',
      (null, _) =>
        'I cannot connect right now. Check your connection and try again, '
            'or talk to our team.',
      _ =>
        'Something went wrong on our side. Try again in a moment, '
            'or talk to our team.',
    };
    setState(() {
      _typing = false;
      _lines
        ..removeWhere((line) => line.fallback)
        ..add(
          _Line(
            mine: false,
            text: text,
            fallback: true,
            rows: [
              (
                icon: LucideIcons400.messageCircle,
                label: 'Talk to our team',
                key: const ValueKey('assistant-team'),
                onTap: () => _startTicket('Talk to our team'),
              ),
            ],
          ),
        );
    });
    _toEnd();
  }

  void _chooseTopic(AssistantAction action) {
    if (_typing || _stage != _Stage.chat) return;
    _ask(
      action.value.isEmpty ? action.label : action.value,
      shown: action.label,
    );
  }

  void _openScreen(String route) {
    if (!isKnownAppRoute(route)) return;
    // Tabs replace what is showing; other screens open on top so Back returns to the chat.
    route.startsWith('/dashboard/') ? context.go(route) : context.push(route);
  }

  /// Starts a request to our team: [said] is the borrower's bubble, [category] the API
  /// category if the assistant named one.
  Future<void> _startTicket(String said, [String? category]) async {
    if (_typing || _stage != _Stage.chat) return;
    _category = ticketTopics.containsKey(category)
        ? category!
        : ticketTopics.containsKey(_topic)
        ? _topic!
        : 'other';
    _stage = _Stage.describe;
    _me(said);
    await _say(
      'What happened? Include the amount, the date and the phone number you used.',
    );
  }

  Future<void> _showSummary(String issue) async {
    _issue = issue;
    _stage = _Stage.confirm;
    await _say(
      'Is this correct?',
      summary: [
        ('Topic', ticketTopics[_category]!.$1),
        ('Issue', issue),
        ('Reply to', 'This chat and a notification'),
      ],
    );
  }

  void _cancel() {
    if (_stage != _Stage.confirm) return;
    _me('Cancel');
    _issue = null;
    _stage = _Stage.chat;
    _say(
      'Okay, nothing was sent. Ask me anything else, or tap Talk to a person.',
    );
  }

  Future<void> _send() async {
    if (!_canSend) return;
    final text = _message.text.trim();
    switch (_stage) {
      case _Stage.chat:
        _message.clear();
        await _ask(text, shown: text, typed: true);
      case _Stage.describe:
        _message.clear();
        _me(text);
        await _showSummary(text);
      case _Stage.confirm || _Stage.sending:
        break;
    }
  }

  Future<void> _confirm() async {
    if (_stage != _Stage.confirm || _issue == null) return;
    _me('Confirm');
    setState(() {
      _stage = _Stage.sending;
      _typing = true;
    });
    try {
      final ticket = await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets',
        idempotent: true,
        body: {
          'category': _category,
          'subject': ticketTopics[_category]!.$2,
          'message': _issue,
        },
      );
      final id = '${(ticket as Map)['id']}';
      if (!mounted) return;
      setState(() => _typing = false);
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

  /// A short answer as a pill.
  Widget _chip(_Choice choice) => Semantics(
    container: true,
    button: true,
    label: choice.label,
    onTap: choice.onTap,
    excludeSemantics: true,
    child: Material(
      key: choice.key,
      color: _grey,
      shape: const StadiumBorder(),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: choice.onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
          child: Text(
            choice.label,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 14,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ),
    ),
  );

  /// A next step as a row with an icon and a chevron.
  Widget _row(_Choice choice) => Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Semantics(
      container: true,
      button: true,
      label: choice.label,
      onTap: choice.onTap,
      excludeSemantics: true,
      child: Material(
        key: choice.key,
        color: _grey,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: choice.onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (choice.icon != null) ...[
                  Icon(choice.icon, size: 17, color: context.lw.brandGreenText),
                  const SizedBox(width: 10),
                ],
                Flexible(
                  child: Text(
                    choice.label,
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Icon(
                  LucideIcons400.chevronRight,
                  size: 16,
                  color: context.lw.textMuted,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  /// Where an answer came from.
  Widget _source(AssistantSource source) {
    final label = 'From: ${source.title}';
    return Semantics(
      container: true,
      label: label,
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: _grey,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              LucideIcons400.bookOpen,
              size: 12,
              color: context.lw.textMuted,
            ),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                label,
                style: TextStyle(color: context.lw.textMuted, fontSize: 12),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// "We've passed this to our team": opens the ticket's conversation.
  Widget _handoff(String ticketId) {
    final lw = context.lw;
    const title = "We've passed this to our team";
    return Semantics(
      container: true,
      button: true,
      label: '$title. Open the conversation',
      onTap: () => widget.onTicket(ticketId),
      excludeSemantics: true,
      child: Material(
        key: const ValueKey('assistant-handoff'),
        color: lw.brandMint.withValues(alpha: 0.22),
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => widget.onTicket(ticketId),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Icon(
                  LucideIcons400.usersRound,
                  size: 18,
                  color: lw.brandGreenText,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: TextStyle(
                          color: lw.text,
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Open the conversation',
                        style: TextStyle(color: lw.textMuted, fontSize: 13),
                      ),
                    ],
                  ),
                ),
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
    );
  }

  Widget _bubble(_Line line) {
    final lw = context.lw;
    final width = MediaQuery.sizeOf(context).width;
    final body = Container(
      padding: const EdgeInsets.fromLTRB(14, 11, 14, 11),
      decoration: BoxDecoration(
        color: context.isDark ? lw.surfaceRaised : Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: line.mine
            ? Border.all(color: lw.brandMint.withValues(alpha: 0.6))
            : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            container: true,
            label:
                '${line.mine ? 'You' : 'Assistant'} said: ${plainReply(line.text)}',
            excludeSemantics: true,
            child: Text.rich(
              TextSpan(
                children: replySpans(
                  line.text,
                  bold: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              style: TextStyle(color: lw.text, fontSize: 15, height: 1.4),
            ),
          ),
          if (line.sources.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [for (final source in line.sources) _source(source)],
            ),
          ],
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
          if (line.ticketId != null) ...[
            const SizedBox(height: 10),
            _handoff(line.ticketId!),
          ],
          if (line.chips.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final choice in line.chips) _chip(choice)],
            ),
          ],
          if (line.rows.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (final choice in line.rows) _row(choice),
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
        Semantics(
          container: true,
          label: 'Assistant is typing',
          child: Container(
            key: const ValueKey('assistant-typing'),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
            decoration: BoxDecoration(
              color: context.isDark ? context.lw.surfaceRaised : Colors.white,
              borderRadius: BorderRadius.circular(18),
            ),
            child: const _TypingDots(),
          ),
        ),
      ],
    ),
  );

  /// Shown above the first message.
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
            'Ask a question below. Our team is available ${SupportContacts.hours}.',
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

  /// The way to a person, under the title at all times.
  PreferredSizeWidget _personBar() {
    final lw = context.lw;
    final free = !_typing && _stage == _Stage.chat;
    return PreferredSize(
      preferredSize: const Size.fromHeight(46),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: Row(
          children: [
            Expanded(
              child: Text(
                'Rather not chat with the assistant?',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: lw.textMuted, fontSize: 13),
              ),
            ),
            const SizedBox(width: 8),
            TextButton.icon(
              key: const ValueKey('assistant-person'),
              style: TextButton.styleFrom(
                backgroundColor: context.isDark
                    ? lw.surfaceRaised
                    : Colors.white,
                foregroundColor: lw.brandGreenText,
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 8,
                ),
                shape: const StadiumBorder(),
                textStyle: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
              onPressed: free ? () => _startTicket('Talk to a person') : null,
              icon: const Icon(LucideIcons400.userRound, size: 16),
              label: const Text('Talk to a person'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final background = context.isDark ? lw.surface : const Color(0xFFF1F2F4);
    final tooLong = _length > assistantMessageLimit;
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
        bottom: _personBar(),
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
                                  shortDate(_lines.first.at.toIso8601String()),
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
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 2),
              child: TextField(
                key: const ValueKey('assistant-input'),
                controller: _message,
                enabled: _canType,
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
                  fillColor: context.isDark ? lw.surfaceRaised : Colors.white,
                  contentPadding: const EdgeInsets.fromLTRB(20, 14, 8, 14),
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
                      onPressed: _canSend ? _send : null,
                      icon: const Icon(LucideIcons400.arrowUp, size: 20),
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 30, 8),
              child: Align(
                alignment: Alignment.centerRight,
                child: Text(
                  '$_length/$assistantMessageLimit',
                  key: const ValueKey('assistant-counter'),
                  semanticsLabel: tooLong
                      ? 'Message too long: $_length of '
                            '$assistantMessageLimit characters'
                      : '$_length of $assistantMessageLimit characters',
                  style: TextStyle(
                    color: tooLong
                        ? Theme.of(context).colorScheme.error
                        : lw.textMuted,
                    fontSize: 11,
                    fontWeight: tooLong ? FontWeight.w700 : FontWeight.w400,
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
