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

/// A message in the assistant's chat, before a request exists.
typedef _Line = ({bool mine, String text, List<Widget> replies});

/// The assistant: asks the topic, offers a quick answer, then takes the issue and opens a
/// request. Runs in the app; only the final message is sent to the server.
class AssistantChat extends StatefulWidget {
  final AppState appState;
  final ValueChanged<String> onTicket;
  const AssistantChat({
    super.key,
    required this.appState,
    required this.onTicket,
  });

  @override
  State<AssistantChat> createState() => _AssistantChatState();
}

class _AssistantChatState extends State<AssistantChat> {
  final _message = TextEditingController();
  final _scroll = ScrollController();
  final List<_Line> _lines = [];
  int? _topic;
  bool _askingIssue = false;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _greet();
  }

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

  void _say(String text, {List<Widget> replies = const []}) {
    setState(() => _lines.add((mine: false, text: text, replies: replies)));
    _toEnd();
  }

  void _me(String text) {
    setState(() {
      // Quick replies only belong to the latest question.
      for (var i = 0; i < _lines.length; i++) {
        final line = _lines[i];
        _lines[i] = (mine: line.mine, text: line.text, replies: const []);
      }
      _lines.add((mine: true, text: text, replies: const []));
    });
    _toEnd();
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

  void _greet() {
    _lines.clear();
    _topic = null;
    _askingIssue = false;
    _say(
      'Hi$_firstName 👋 I am the LendWise assistant. What do you need help with?',
      replies: [
        for (final (index, topic) in assistantTopics.indexed)
          _Reply(
            key: ValueKey('topic-$index'),
            icon: topic.$3,
            label: topic.$2,
            onTap: () => _pickTopic(index),
          ),
      ],
    );
  }

  void _pickTopic(int index) {
    final topic = assistantTopics[index];
    _me(topic.$2);
    _topic = index;
    final answer = topic.$5;
    if (answer == null) {
      _askIssue();
      return;
    }
    _say(
      answer,
      replies: [
        _Reply(
          key: const ValueKey('answer-helped'),
          icon: LucideIcons400.thumbsUp,
          label: 'That helps',
          onTap: () {
            _me('That helps');
            _say(
              'Glad to help! Anything else?',
              replies: [
                _Reply(
                  icon: LucideIcons400.rotateCcw,
                  label: 'Another question',
                  onTap: () => setState(_greet),
                ),
              ],
            );
          },
        ),
        _Reply(
          key: const ValueKey('answer-person'),
          icon: LucideIcons400.headset,
          label: 'Talk to our team',
          onTap: () {
            _me('Talk to our team');
            _askIssue();
          },
        ),
      ],
    );
  }

  void _askIssue() {
    _askingIssue = true;
    _say(
      'Tell us what happened. Include the amount, the date and the number you used, '
      'and our team will reply here.',
    );
  }

  Future<void> _send() async {
    final text = _message.text.trim();
    if (text.isEmpty || _sending) return;
    if (!_askingIssue || _topic == null) {
      _me(text);
      _message.clear();
      _say('Please choose a topic first so the right person helps you.');
      setState(_greet);
      return;
    }
    final topic = assistantTopics[_topic!];
    setState(() => _sending = true);
    try {
      final ticket = await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets',
        idempotent: true,
        body: {'category': topic.$1, 'subject': topic.$4, 'message': text},
      );
      _message.clear();
      widget.onTicket('${(ticket as Map)['id']}');
    } on ApiException catch (error) {
      _say(error.message);
    } catch (_) {
      _say('That did not send. Check your connection and try again.');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Widget _bubble(_Line line) {
    final lw = context.lw;
    final background = line.mine
        ? (context.isDark ? const Color(0xFF1C4A35) : const Color(0xFFD7F5E3))
        : (context.isDark ? lw.surfaceRaised : Colors.white);
    return Column(
      crossAxisAlignment: line.mine
          ? CrossAxisAlignment.end
          : CrossAxisAlignment.start,
      children: [
        ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: MediaQuery.sizeOf(context).width * 0.78,
          ),
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 5),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            decoration: BoxDecoration(
              color: background,
              borderRadius: BorderRadius.circular(18),
              boxShadow: line.mine ? null : softShadow(context),
            ),
            child: Text(
              line.text,
              style: TextStyle(color: lw.text, fontSize: 15, height: 1.4),
            ),
          ),
        ),
        if (line.replies.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4, bottom: 6),
            child: Wrap(spacing: 8, runSpacing: 8, children: line.replies),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final background = context.isDark ? lw.surface : const Color(0xFFF6F4EF);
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
                    'Assistant · team replies in a few hours',
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: lw.textMuted, fontSize: 12),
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
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                controller: _scroll,
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                children: [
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
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
              decoration: BoxDecoration(
                color: context.isDark ? lw.surfaceRaised : Colors.white,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(24),
                ),
                boxShadow: softShadow(context),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      key: const ValueKey('assistant-input'),
                      controller: _message,
                      minLines: 1,
                      maxLines: 5,
                      textCapitalization: TextCapitalization.sentences,
                      style: TextStyle(color: lw.text),
                      decoration: InputDecoration(
                        hintText: _askingIssue
                            ? 'Describe your issue…'
                            : 'Choose a topic above',
                        filled: true,
                        fillColor: background,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(16),
                          borderSide: BorderSide(
                            color: lw.textMuted.withValues(alpha: 0.15),
                          ),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(16),
                          borderSide: BorderSide(
                            color: lw.textMuted.withValues(alpha: 0.15),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 50,
                    height: 50,
                    child: IconButton.filled(
                      key: const ValueKey('assistant-send'),
                      tooltip: 'Send',
                      style: IconButton.styleFrom(
                        backgroundColor: lw.brandMint,
                        foregroundColor: lw.brandNavy,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                      onPressed: _sending ? null : _send,
                      icon: _sending
                          ? const SizedBox.square(
                              dimension: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(LucideIcons400.send),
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

/// A tappable answer under the assistant's question.
class _Reply extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _Reply({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    return PressScale(
      child: Material(
        color: context.isDark ? lw.surfaceRaised : Colors.white,
        shape: StadiumBorder(
          side: BorderSide(color: lw.brandMint.withValues(alpha: 0.7)),
        ),
        child: InkWell(
          customBorder: const StadiumBorder(),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 17, color: lw.brandGreenText),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: TextStyle(
                    color: lw.text,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
