import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_feedback.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// One line in the live chat.
class ChatLine {
  const ChatLine({required this.mine, required this.text, required this.at, this.from, this.staff = false});

  /// Written by a person on the LendWise team (not an automatic message).
  final bool staff;

  final bool mine;
  final String text;
  final DateTime at;

  /// Who wrote it when it isn't the borrower: a staff name or "LendWise".
  final String? from;
}

/// What the live chat needs: load the thread, send a message.
abstract interface class LiveChat {
  /// The conversation so far, or empty when none is open. Also returns the reference.
  Future<(String?, List<ChatLine>)> load();
  Future<void> send(String text);
}

/// "Talk to a person": a chat with the LendWise team, kept as a support ticket.
class LiveChatScreen extends StatefulWidget {
  const LiveChatScreen({
    super.key,
    required this.chat,
    required this.onBack,
    this.userAvatar,
    this.userName = '',
  });

  final LiveChat chat;
  final ImageProvider? userAvatar;
  final String userName;
  final VoidCallback onBack;

  @override
  State<LiveChatScreen> createState() => _LiveChatScreenState();
}

class _LiveChatScreenState extends State<LiveChatScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  List<ChatLine> _lines = [];
  String? _reference;
  bool _loading = true;
  bool _sending = false;
  String? _error;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _refresh();
    // New replies from the team arrive by polling, as the API suggests.
    _poll = Timer.periodic(const Duration(seconds: 6), (_) => _refresh(quiet: true));
  }

  @override
  void dispose() {
    _poll?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _refresh({bool quiet = false}) async {
    try {
      final (ref, lines) = await widget.chat.load();
      if (!mounted) return;
      final grew = lines.length != _lines.length;
      setState(() {
        _reference = ref;
        _lines = lines;
        _loading = false;
        _error = null;
      });
      if (grew) _toEnd();
    } catch (e) {
      if (!mounted || quiet) return;
      setState(() {
        _loading = false;
        _error = '$e';
      });
    }
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) {
          _scroll.animateTo(_scroll.position.maxScrollExtent,
              duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic);
        }
      });

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() {
      _sending = true;
      _lines = [..._lines, ChatLine(mine: true, text: text, at: DateTime.now())];
    });
    _input.clear();
    _toEnd();
    try {
      await widget.chat.send(text);
      await _refresh(quiet: true);
    } catch (e) {
      if (mounted) {
        lwToast(context, '$e', success: false);
        _input.text = text;
        await _refresh(quiet: true);
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink = context.c(0x201923);
    final soft = context.c(0x615967);
    final purple = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1);
    final screenW = MediaQuery.sizeOf(context).width;
    final bubbleMaxW = screenW >= 600
        ? math.min(screenW * 0.78, 440.0)
        : (screenW < 360 ? screenW - 96 : 270.0);
    Widget bubble(ChatLine l) => Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Row(
            mainAxisAlignment: l.mine ? MainAxisAlignment.end : MainAxisAlignment.start,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (!l.mine) ...[
                l.staff ? LwPersonAvatar(name: l.from, size: 28) : const LwBrandAvatar(size: 28),
                const SizedBox(width: 8),
              ],
              Flexible(child: Container(
            constraints: BoxConstraints(maxWidth: bubbleMaxW),
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
            decoration: BoxDecoration(
              color: l.mine ? context.c(0xF0E6F5) : c.surface,
              borderRadius: BorderRadius.only(
                topLeft: const Radius.circular(20),
                topRight: const Radius.circular(20),
                bottomLeft: Radius.circular(l.mine ? 20 : 8),
                bottomRight: Radius.circular(l.mine ? 8 : 20),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!l.mine && l.from != null) ...[
                  Text(l.from!, style: lwText(12, weight: FontWeight.w700, color: purple)),
                  const SizedBox(height: 3),
                ],
                Text(l.text, style: lwText(14, color: ink, height: 1.35)),
                const SizedBox(height: 4),
                Text(DateFormat('HH:mm').format(l.at), style: lwText(11, color: soft)),
              ],
            ),
          )),
              if (l.mine) ...[
                const SizedBox(width: 8),
                LwPersonAvatar(image: widget.userAvatar, name: widget.userName, size: 28),
              ],
            ],
          ),
        );
    return Scaffold(
      backgroundColor: context.c(0xF5F4F5),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 3, 18, 6),
              child: Row(
                children: [
                  Semantics(
                    button: true,
                    label: 'Back',
                    child: LwPressable(
                      onTap: widget.onBack,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: LwSvg('help_back', width: 20, height: 20, color: ink),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'LendWise team',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: lwText(20, weight: FontWeight.w700, color: ink),
                        ),
                        Text(
                          _reference == null ? 'Usually replies within a few hours' : 'Ticket $_reference',
                          style: lwText(12, color: soft),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: _loading
                  ? Center(child: LwDots(color: purple))
                  : ListView(
                      controller: _scroll,
                      padding: const EdgeInsets.fromLTRB(18, 0, 18, 16),
                      children: [
                        if (_error != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 40),
                            child: Text(_error!, textAlign: TextAlign.center, style: lwText(14, color: soft)),
                          )
                        else if (_lines.isEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 60),
                            child: Column(
                              children: [
                                Container(
                                  width: 72,
                                  height: 72,
                                  decoration: BoxDecoration(color: context.c(0xF0E6F5), shape: BoxShape.circle),
                                  alignment: Alignment.center,
                                  child: LwSvg('nt_chat', width: 30, height: 30, color: purple),
                                ),
                                const SizedBox(height: 16),
                                Text('Talk to our team',
                                    style: lwText(20, weight: FontWeight.w700, color: ink)),
                                const SizedBox(height: 6),
                                Text(
                                  'Write your question below. A person from LendWise will reply here.',
                                  textAlign: TextAlign.center,
                                  style: lwText(14, color: soft, height: 1.35),
                                ),
                              ],
                            ),
                          ),
                        for (final l in _lines) bubble(l),
                      ],
                    ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
              child: Container(
                constraints: const BoxConstraints(minHeight: 52),
                padding: const EdgeInsets.fromLTRB(16, 6, 6, 6),
                decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(26)),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _input,
                        textInputAction: TextInputAction.send,
                        minLines: 1,
                        maxLines: 4,
                        onSubmitted: (_) => _send(),
                        maxLength: 2000,
                        style: lwText(14, color: ink),
                        cursorColor: ink,
                        decoration: InputDecoration(
                          isCollapsed: true,
                          counterText: '',
                          border: InputBorder.none,
                          hintText: 'Write a message…',
                          hintStyle: lwText(14, color: soft),
                        ),
                      ),
                    ),
                    LwPressable(
                      onTap: _send,
                      child: Container(
                        width: 40,
                        height: 40,
                        decoration: const BoxDecoration(color: LwColors.yellow, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: _sending
                            ? const LwDots(color: Color(0xFF281B2D), size: 5)
                            : const LwSvg('help_send', width: 20, height: 20, color: Color(0xFF281B2D)),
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
