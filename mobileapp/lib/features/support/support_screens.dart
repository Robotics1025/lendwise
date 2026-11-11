import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/config/support_contacts.dart';
import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../dashboard/help_screen.dart';
import '../dashboard/loan_widgets.dart';

/// What a help request is about, as the API names it.
const supportCategories = [
  ('loan', 'My loan', LucideIcons400.wallet),
  ('repayment', 'Repaying', LucideIcons400.arrowUpRight),
  ('payout', 'Money not received', LucideIcons400.arrowDownLeft),
  ('account', 'My account', LucideIcons400.userRound),
  ('id_check', 'ID check', LucideIcons400.idCard),
  ('other', 'Something else', LucideIcons400.messageCircle),
];

(String, Tone) ticketStatus(Object? status) => switch (status) {
  'answered' => ('Replied', Tone.positive),
  'closed' => ('Closed', Tone.neutral),
  _ => ('Open', Tone.warning),
};

/// "14:05" today, otherwise "12 Nov".
String chatTime(Object? iso) {
  final at = DateTime.tryParse('$iso')?.toLocal();
  if (at == null) return '';
  final now = DateTime.now();
  if (at.year == now.year && at.month == now.month && at.day == now.day) {
    return '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';
  }
  return shortDate(at.toIso8601String()).replaceAll(RegExp(r' \d{4}$'), '');
}

/// The Help tab: start a chat, follow your requests, quick answers and contacts.
class SupportTab extends StatefulWidget {
  final AppState appState;
  const SupportTab({super.key, required this.appState});

  @override
  State<SupportTab> createState() => _SupportTabState();
}

class _SupportTabState extends State<SupportTab> {
  List<Map<String, dynamic>>? _tickets;
  bool _failed = false;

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
      if (!mounted) return;
      setState(() {
        _tickets = ((data as Map)['items'] as List)
            .cast<Map<String, dynamic>>();
        _failed = false;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _newRequest() async {
    await context.push('/support/new');
    await _load();
  }

  Widget _heading(String text) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 28, 4, 12),
    child: Text(
      text,
      style: TextStyle(
        color: context.lw.text,
        fontSize: 19,
        fontWeight: FontWeight.w700,
      ),
    ),
  );

  Widget _chatCard() => Container(
    padding: const EdgeInsets.all(22),
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(24),
      gradient: const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0xFF0B2239), Color(0xFF123B52)],
      ),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'How can we help?',
          style: TextStyle(
            color: Colors.white,
            fontSize: 24,
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 6),
        const Text(
          'Tell us what happened and chat with our team.',
          style: TextStyle(color: Color(0xFFB9C6D3), fontSize: 15),
        ),
        const SizedBox(height: 18),
        PressScale(
          child: FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF22D172),
              foregroundColor: const Color(0xFF0B2239),
              padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14),
              textStyle: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
            onPressed: _newRequest,
            icon: const Icon(LucideIcons400.messageCirclePlus),
            label: const Text('Start a chat'),
          ),
        ),
      ],
    ),
  );

  Widget _ticket(Map<String, dynamic> ticket) {
    final (label, tone) = ticketStatus(ticket['status']);
    final last = ticket['last_message'] as Map<String, dynamic>?;
    final unread = ticket['unread_count'] as int? ?? 0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: LwCard(
        onTap: () async {
          await context.push('/support/tickets/${ticket['id']}');
          await _load();
        },
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            CircleAvatar(
              radius: 22,
              backgroundColor: context.lw.surfaceRaised,
              child: Icon(
                LucideIcons400.messagesSquare,
                color: context.lw.text,
                size: 20,
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${ticket['subject']}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: context.lw.text,
                            fontSize: 16,
                            fontWeight: unread > 0
                                ? FontWeight.w800
                                : FontWeight.w600,
                          ),
                        ),
                      ),
                      Text(
                        chatTime(last?['created_at'] ?? ticket['updated_at']),
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          last == null
                              ? '${ticket['reference']}'
                              : '${last['body']}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: context.lw.textMuted,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      if (unread > 0)
                        CircleAvatar(
                          radius: 10,
                          backgroundColor: context.lw.brandMint,
                          child: Text(
                            '$unread',
                            style: TextStyle(
                              color: context.lw.brandNavy,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        )
                      else
                        StatusChip(label, tone: tone),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _contact(DuoIcon icon, String label, Uri uri) => Expanded(
    child: PressScale(
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => openOrExplain(context, uri),
        child: Column(
          children: [
            IconTile(icon, size: 58),
            const SizedBox(height: 8),
            Text(
              label,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final tickets = _tickets;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const TabHeader(title: 'Help'),
        Expanded(
          child: RefreshIndicator(
            color: context.lwPrimary,
            onRefresh: _load,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
              children: [
                Appear(child: _chatCard()),
                if (tickets != null && tickets.isNotEmpty) ...[
                  _heading('Your conversations'),
                  for (final (index, ticket) in tickets.indexed)
                    Appear(delay: 60 * index, child: _ticket(ticket)),
                ] else if (_failed)
                  Padding(
                    padding: const EdgeInsets.only(top: 18),
                    child: Text(
                      'Chat is not available right now. Call or WhatsApp us below.',
                      style: TextStyle(color: context.lw.textMuted),
                    ),
                  ),
                _heading('Other ways to reach us'),
                Row(
                  children: [
                    _contact(
                      PhosphorIconsDuotone.deviceMobile,
                      'Call',
                      SupportContacts.callUri,
                    ),
                    _contact(
                      PhosphorIconsDuotone.chatCircleText,
                      'WhatsApp',
                      SupportContacts.whatsappUri,
                    ),
                    _contact(
                      PhosphorIconsDuotone.fileText,
                      'Email',
                      SupportContacts.emailUri(),
                    ),
                  ],
                ),
                _heading('Quick answers'),
                for (final (question, answer) in helpFaq)
                  Theme(
                    data: Theme.of(context)
                        .copyWith(dividerColor: Colors.transparent),
                    child: ExpansionTile(
                      tilePadding: const EdgeInsets.symmetric(horizontal: 4),
                      childrenPadding: const EdgeInsets.fromLTRB(4, 0, 4, 14),
                      iconColor: context.lw.text,
                      collapsedIconColor: context.lw.textMuted,
                      title: Text(
                        question,
                        style: TextStyle(
                          color: context.lw.text,
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      children: [
                        Text(
                          answer,
                          style: TextStyle(
                            color: context.lw.textMuted,
                            fontSize: 15,
                            height: 1.45,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Start a help request: what it is about and what happened.
class NewTicketScreen extends StatefulWidget {
  final AppState appState;
  const NewTicketScreen({super.key, required this.appState});

  @override
  State<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends State<NewTicketScreen> {
  final _subject = TextEditingController();
  final _message = TextEditingController();
  String? _category;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final subject = _subject.text.trim();
    final message = _message.text.trim();
    if (_category == null) {
      setState(() => _error = 'Choose what your question is about.');
      return;
    }
    if (subject.length < 3 || message.isEmpty) {
      setState(() => _error = 'Add a short title and tell us what happened.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ticket = await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets',
        idempotent: true,
        body: {'category': _category, 'subject': subject, 'message': message},
      );
      if (mounted) {
        context.pushReplacement('/support/tickets/${(ticket as Map)['id']}');
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  InputDecoration _field(String label, {String? hint}) => InputDecoration(
    labelText: label,
    hintText: hint,
    alignLabelWithHint: true,
    filled: true,
    fillColor: context.lw.surfaceRaised,
    border: OutlineInputBorder(
      borderRadius: BorderRadius.circular(16),
      borderSide: BorderSide.none,
    ),
  );

  @override
  Widget build(BuildContext context) => DetailPage(
    title: 'New request',
    subtitle: 'Our team replies here, usually within a few hours.',
    bottom: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        ErrorLine(_error),
        PrimaryButton(label: 'Send', busy: _busy, onPressed: _send),
      ],
    ),
    children: [
      Text(
        'What is it about?',
        style: TextStyle(
          color: context.lw.text,
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
      ),
      const SizedBox(height: 12),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final (key, label, icon) in supportCategories)
            ChoiceChip(
              key: ValueKey('category-$key'),
              avatar: Icon(icon, size: 18),
              label: Text(label),
              selected: _category == key,
              onSelected: (_) => setState(() {
                _category = key;
                _error = null;
              }),
            ),
        ],
      ),
      const SizedBox(height: 22),
      TextField(
        key: const ValueKey('ticket-subject'),
        controller: _subject,
        maxLength: 80,
        textCapitalization: TextCapitalization.sentences,
        style: TextStyle(color: context.lw.text),
        decoration: _field('Title', hint: 'My repayment is not showing'),
      ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('ticket-message'),
        controller: _message,
        minLines: 5,
        maxLines: 8,
        maxLength: 2000,
        textCapitalization: TextCapitalization.sentences,
        style: TextStyle(color: context.lw.text),
        decoration: _field(
          'What happened?',
          hint: 'Tell us the date, amount and number used.',
        ),
      ),
    ],
  );
}

/// One help request as a chat with our team. Checks for replies every few seconds.
class TicketChatScreen extends StatefulWidget {
  final AppState appState;
  final String ticketId;
  final Duration interval;
  const TicketChatScreen({
    super.key,
    required this.appState,
    required this.ticketId,
    this.interval = const Duration(seconds: 4),
  });

  @override
  State<TicketChatScreen> createState() => _TicketChatScreenState();
}

class _TicketChatScreenState extends State<TicketChatScreen> {
  final _message = TextEditingController();
  final _scroll = ScrollController();
  Map<String, dynamic>? _ticket;
  Timer? _timer;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(widget.interval, (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _message.dispose();
    _scroll.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _messages =>
      ((_ticket?['messages'] as List?) ?? const [])
          .cast<Map<String, dynamic>>();

  Future<void> _load() async {
    try {
      final data = await widget.appState.api.request(
        'GET',
        '/v1/me/support/tickets/${widget.ticketId}',
      );
      if (!mounted) return;
      final before = _messages.length;
      setState(() {
        _ticket = (data as Map).cast<String, dynamic>();
        _error = null;
      });
      if (_messages.length != before) _toEnd();
    } on ApiException catch (error) {
      if (mounted && _ticket == null) setState(() => _error = error.message);
    } catch (_) {
      if (mounted && _ticket == null) {
        setState(() => _error = 'Check your connection and try again.');
      }
    }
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

  Future<void> _send() async {
    final body = _message.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets/${widget.ticketId}/messages',
        idempotent: true,
        body: {'body': body},
      );
      _message.clear();
      await _load();
    } on ApiException catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.message)));
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Not sent. Check your connection.')),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _close() async {
    final sure = await confirmSheet(
      context,
      title: 'Mark as solved?',
      body: 'This closes the conversation. You can start a new one any time.',
      confirm: 'Mark as solved',
      cancel: 'Keep open',
    );
    if (!sure) return;
    try {
      await widget.appState.api.request(
        'POST',
        '/v1/me/support/tickets/${widget.ticketId}/close',
      );
      await _load();
    } catch (_) {}
  }

  Widget _bubble(Map<String, dynamic> message) {
    final mine = message['author'] == 'borrower';
    final system = message['author'] == 'system';
    final lw = context.lw;
    if (system) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              color: lw.surfaceRaised,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Text(
              '${message['body']}',
              textAlign: TextAlign.center,
              style: TextStyle(color: lw.textMuted, fontSize: 13),
            ),
          ),
        ),
      );
    }
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.78,
        ),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 4),
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 8),
          decoration: BoxDecoration(
            color: mine ? const Color(0xFF123B52) : lw.surfaceRaised,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(18),
              topRight: const Radius.circular(18),
              bottomLeft: Radius.circular(mine ? 18 : 4),
              bottomRight: Radius.circular(mine ? 4 : 18),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (!mine)
                Padding(
                  padding: const EdgeInsets.only(bottom: 2),
                  child: Text(
                    '${message['author_name'] ?? 'LendWise support'}',
                    style: TextStyle(
                      color: lw.brandGreenText,
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              Text(
                '${message['body']}',
                style: TextStyle(
                  color: mine ? Colors.white : lw.text,
                  fontSize: 15,
                  height: 1.35,
                ),
              ),
              const SizedBox(height: 4),
              Align(
                alignment: Alignment.bottomRight,
                child: Text(
                  chatTime(message['created_at']),
                  style: TextStyle(
                    color: mine ? const Color(0xFFB9C6D3) : lw.textMuted,
                    fontSize: 11,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ticket = _ticket;
    final lw = context.lw;
    final closed = ticket?['status'] == 'closed';
    final (label, tone) = ticketStatus(ticket?['status']);
    return Scaffold(
      backgroundColor: lw.surface,
      appBar: AppBar(
        backgroundColor: lw.surface,
        surfaceTintColor: Colors.transparent,
        titleSpacing: 0,
        leading: IconButton(
          tooltip: 'Back',
          icon: Icon(LucideIcons400.arrowLeft, color: lw.text),
          onPressed: () => context.pop(),
        ),
        title: Row(
          children: [
            CircleAvatar(
              radius: 19,
              backgroundColor: lw.brandNavy,
              child: const LendwiseMark(size: 18, color: Colors.white),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    ticket == null ? 'Support' : '${ticket['subject']}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: lw.text,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  if (ticket != null)
                    Text(
                      '${ticket['reference']} · $label',
                      style: TextStyle(
                        color: tone == Tone.positive
                            ? lw.brandGreenText
                            : lw.textMuted,
                        fontSize: 12,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (ticket != null && !closed)
            TextButton(onPressed: _close, child: const Text('Solved')),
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
              child: ticket == null
                  ? (_error == null
                        ? const LoadingView()
                        : Center(child: ErrorLine(_error)))
                  : ListView.builder(
                      controller: _scroll,
                      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                      itemCount: _messages.length,
                      itemBuilder: (_, index) => _bubble(_messages[index]),
                    ),
            ),
            if (closed)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                color: lw.surfaceRaised,
                child: Text(
                  'This conversation is closed. Start a new one from Help.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: lw.textMuted),
                ),
              )
            else
              Container(
                padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
                decoration: BoxDecoration(
                  color: lw.surface,
                  border: Border(top: BorderSide(color: lw.surfaceRaised)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: TextField(
                        key: const ValueKey('chat-input'),
                        controller: _message,
                        minLines: 1,
                        maxLines: 5,
                        textCapitalization: TextCapitalization.sentences,
                        style: TextStyle(color: lw.text),
                        decoration: InputDecoration(
                          hintText: 'Write a message',
                          filled: true,
                          fillColor: lw.surfaceRaised,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(24),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    IconButton.filled(
                      key: const ValueKey('chat-send'),
                      tooltip: 'Send',
                      style: IconButton.styleFrom(
                        backgroundColor: lw.brandMint,
                        foregroundColor: lw.brandNavy,
                        fixedSize: const Size(48, 48),
                      ),
                      onPressed: _sending ? null : _send,
                      icon: const Icon(LucideIcons400.sendHorizontal),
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
