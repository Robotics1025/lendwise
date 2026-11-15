import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/config/support_contacts.dart';
import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/validation/form_rules.dart';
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

/// Past and open help conversations, other ways to reach us and quick answers.
class SupportHistoryScreen extends StatefulWidget {
  final AppState appState;
  const SupportHistoryScreen({super.key, required this.appState});

  @override
  State<SupportHistoryScreen> createState() => _SupportHistoryScreenState();
}

class _SupportHistoryScreenState extends State<SupportHistoryScreen> {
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

  void _newRequest() => context.go('/dashboard/help');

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
            label: const Text('Open chat'),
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
    return Scaffold(
      backgroundColor: context.lw.surface,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppBar(
              backgroundColor: context.lw.surface,
              surfaceTintColor: Colors.transparent,
              leading: IconButton(
                tooltip: 'Back',
                icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
                onPressed: () => context.pop(),
              ),
              title: Text(
                'Conversations',
                style: TextStyle(
                  color: context.lw.text,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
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
                          tilePadding: const EdgeInsets.symmetric(
                            horizontal: 4,
                          ),
                          childrenPadding: const EdgeInsets.fromLTRB(
                            4,
                            0,
                            4,
                            14,
                          ),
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
        ),
      ),
    );
  }
}

/// One help request as a chat with our team. Checks for replies every few seconds.
class TicketChatScreen extends StatefulWidget {
  final AppState appState;
  final String ticketId;
  final Duration interval;

  /// Shown inside the Help tab: no back button, and a link to past conversations.
  final bool embedded;
  final VoidCallback? onClosed;
  const TicketChatScreen({
    super.key,
    required this.appState,
    required this.ticketId,
    this.interval = const Duration(seconds: 4),
    this.embedded = false,
    this.onClosed,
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
      widget.onClosed?.call();
    } catch (_) {}
  }

  static const _mineLight = Color(0xFFD7F5E3);
  static const _mineDark = Color(0xFF1C4A35);

  /// "TODAY", "YESTERDAY" or "12 NOV", for the separators between days.
  String _day(Object? iso) {
    final at = DateTime.tryParse('$iso')?.toLocal();
    if (at == null) return '';
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final day = DateTime(at.year, at.month, at.day);
    final days = today.difference(day).inDays;
    if (days == 0) return 'TODAY';
    if (days == 1) return 'YESTERDAY';
    return shortDate(at.toIso8601String()).toUpperCase();
  }

  Widget _daySeparator(String label) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 14),
    child: Center(
      child: Text(
        label,
        style: TextStyle(
          color: context.lw.textMuted,
          fontSize: 12,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.6,
        ),
      ),
    ),
  );

  /// The request this chat is about, pinned at the top like a shared card.
  Widget _contextCard(Map<String, dynamic> ticket) {
    final lw = context.lw;
    final category = supportCategories
        .where((c) => c.$1 == ticket['category'])
        .firstOrNull;
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.isDark ? lw.surfaceRaised : Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: softShadow(context),
      ),
      child: Row(
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: lw.brandMint.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(
              category?.$3 ?? LucideIcons400.messageCircle,
              color: lw.brandGreenText,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${ticket['subject']}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: lw.text,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '${category?.$2 ?? 'Help request'} · ${ticket['reference']}',
                  style: TextStyle(color: lw.textMuted, fontSize: 13),
                ),
              ],
            ),
          ),
          StatusChip(
            ticketStatus(ticket['status']).$1,
            tone: ticketStatus(ticket['status']).$2,
          ),
        ],
      ),
    );
  }

  Widget _bubble(Map<String, dynamic> message) {
    final mine = message['author'] == 'borrower';
    final system = message['author'] == 'system';
    final lw = context.lw;
    if (system) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              color: lw.brandMint.withValues(alpha: 0.12),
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
    final background = mine
        ? (context.isDark ? _mineDark : _mineLight)
        : (context.isDark ? lw.surfaceRaised : Colors.white);
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.76,
        ),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 5),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(18),
            boxShadow: mine ? null : softShadow(context),
          ),
          child: Column(
            crossAxisAlignment: mine
                ? CrossAxisAlignment.end
                : CrossAxisAlignment.start,
            children: [
              if (!mine && message['author_name'] != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 3),
                  child: Text(
                    '${message['author_name']}',
                    style: TextStyle(
                      color: lw.brandGreenText,
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              Text(
                '${message['body']}',
                style: TextStyle(color: lw.text, fontSize: 15, height: 1.4),
              ),
              const SizedBox(height: 6),
              Text(
                chatTime(message['created_at']),
                style: TextStyle(color: lw.textMuted, fontSize: 11),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Messages with a day separator whenever the day changes.
  List<Widget> _thread(Map<String, dynamic> ticket) {
    final items = <Widget>[_contextCard(ticket)];
    String? lastDay;
    for (final message in _messages) {
      final day = _day(message['created_at']);
      if (day.isNotEmpty && day != lastDay) {
        items.add(_daySeparator(day));
        lastDay = day;
      }
      items.add(_bubble(message));
    }
    return items;
  }

  @override
  Widget build(BuildContext context) {
    final ticket = _ticket;
    final lw = context.lw;
    final closed = ticket?['status'] == 'closed';
    final thread = ticket == null ? const <Widget>[] : _thread(ticket);
    final chatBackground = context.isDark
        ? lw.surface
        : const Color(0xFFF6F4EF);
    return Scaffold(
      backgroundColor: chatBackground,
      appBar: AppBar(
        backgroundColor: chatBackground,
        surfaceTintColor: Colors.transparent,
        titleSpacing: widget.embedded ? 16 : 0,
        automaticallyImplyLeading: false,
        leading: widget.embedded
            ? null
            : IconButton(
                tooltip: 'Back',
                icon: Icon(LucideIcons400.arrowLeft, color: lw.text),
                onPressed: () => context.pop(),
              ),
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
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          'LendWise Support',
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: lw.text,
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      Icon(
                        LucideIcons400.badgeCheck,
                        size: 16,
                        color: lw.brandGreenText,
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      Container(
                        width: 7,
                        height: 7,
                        decoration: BoxDecoration(
                          color: closed ? lw.textMuted : lw.brandMint,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Flexible(
                        child: Text(
                          closed
                              ? 'Conversation closed'
                              : 'Replies in a few hours',
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: lw.textMuted, fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (widget.embedded)
            IconButton(
              tooltip: 'Past conversations',
              icon: Icon(LucideIcons400.history, color: lw.text),
              onPressed: () => context.push('/support/history'),
            ),
          if (ticket != null && !closed)
            IconButton(
              tooltip: 'Mark as solved',
              icon: Icon(LucideIcons400.circleCheckBig, color: lw.text),
              onPressed: _close,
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
              child: ticket == null
                  ? (_error == null
                        ? const LoadingView()
                        : Center(child: ErrorLine(_error)))
                  : ListView(
                      controller: _scroll,
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                      children: thread,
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
                        key: const ValueKey('chat-input'),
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
                        minLines: 1,
                        maxLines: 5,
                        textCapitalization: TextCapitalization.sentences,
                        style: TextStyle(color: lw.text),
                        decoration: InputDecoration(
                          hintText: 'Type a message…',
                          filled: true,
                          fillColor: context.isDark
                              ? lw.surface
                              : const Color(0xFFF6F4EF),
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
                        key: const ValueKey('chat-send'),
                        tooltip: 'Send',
                        style: IconButton.styleFrom(
                          backgroundColor: lw.brandMint,
                          foregroundColor: lw.brandNavy,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: _sending ? null : _send,
                        icon: const Icon(LucideIcons400.send),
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
