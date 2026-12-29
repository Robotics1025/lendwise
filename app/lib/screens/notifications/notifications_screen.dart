import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

enum NoticeKind { moneySent, offer, received, support, identity, reminder, limitUp, friend }

enum NoticeFilter { all, money, reminders, account }

class Notice {
  Notice({
    required this.kind,
    required this.title,
    required this.body,
    required this.at,
    this.unread = false,
    this.route,
    this.id,
  });

  /// The API's notification id, when it came from the server.
  final String? id;

  final NoticeKind kind;
  final String title;
  final String body;
  final DateTime at;
  bool unread;

  /// Where tapping it goes, if anywhere.
  final String? route;

  NoticeFilter get group => switch (kind) {
        NoticeKind.moneySent || NoticeKind.offer || NoticeKind.received => NoticeFilter.money,
        NoticeKind.reminder => NoticeFilter.reminders,
        _ => NoticeFilter.account,
      };
}

/// N1 "Notifications", N2 filtered and N3 empty.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({
    super.key,
    required this.notices,
    required this.onBack,
    required this.onSettings,
    required this.onOpen,
    this.now,
    this.onMarkAll,
    this.pushOff = false,
    this.onTurnOn,
  });

  final VoidCallback? onMarkAll;

  /// Phone notifications are switched off for LendWise.
  final bool pushOff;
  final VoidCallback? onTurnOn;

  final List<Notice> notices;
  final VoidCallback onBack;
  final VoidCallback onSettings;
  final ValueChanged<Notice> onOpen;
  final DateTime? now;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  NoticeFilter _filter = NoticeFilter.all;

  static const _icons = {
    NoticeKind.moneySent: 'nt_money',
    NoticeKind.offer: 'nt_offer',
    NoticeKind.received: 'nt_inbox',
    NoticeKind.support: 'nt_chat',
    NoticeKind.identity: 'nt_id',
    NoticeKind.reminder: 'nt_clock',
    NoticeKind.limitUp: 'nt_up',
    NoticeKind.friend: 'nt_gift',
  };

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final now = widget.now ?? DateTime.now();
    final purple = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF642586);
    final ink = context.c(0x261A2B);
    final soft = context.c(0x655A6C);
    final unread = widget.notices.where((n) => n.unread).length;
    final shown = widget.notices
        .where((n) => _filter == NoticeFilter.all || n.group == _filter)
        .toList()
      ..sort((a, b) => b.at.compareTo(a.at));
    final today = DateTime(now.year, now.month, now.day);
    String groupOf(Notice n) {
      final d = DateTime(n.at.year, n.at.month, n.at.day);
      if (d == today) return 'TODAY';
      if (d == today.subtract(const Duration(days: 1))) return 'YESTERDAY';
      return 'EARLIER';
    }

    final groups = <String, List<Notice>>{};
    for (final n in shown) {
      groups.putIfAbsent(groupOf(n), () => []).add(n);
    }

    Widget filter(NoticeFilter f, String label) {
      final on = _filter == f;
      return GestureDetector(
        onTap: () => setState(() => _filter = f),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
          decoration: BoxDecoration(
            color: on ? const Color(0xFF662589) : c.surface,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(label,
                  maxLines: 1,
                  softWrap: false,
                  style: lwText(14,
                      weight: FontWeight.w600,
                      color: on ? Colors.white : ink,
                      height: 1.3)),
              if (f == NoticeFilter.all && unread > 0) ...[
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  decoration: BoxDecoration(
                    color: on ? const Color(0xFF8039A2) : context.c(0xEFE2F6),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text('$unread',
                      style: lwText(12,
                          weight: FontWeight.w700,
                          color: on ? Colors.white : purple,
                          height: 1.3)),
                ),
              ],
            ],
          ),
        ),
      );
    }

    Widget row(Notice n, bool last) {
      final yellow = n.kind == NoticeKind.reminder || n.kind == NoticeKind.friend;
      final time = groupOf(n) == 'EARLIER'
          ? DateFormat('d MMM').format(n.at)
          : DateFormat('HH:mm').format(n.at);
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          setState(() => n.unread = false);
          widget.onOpen(n);
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(
            border: last ? null : Border(bottom: BorderSide(color: context.c(0xE4E9E6))),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: yellow ? context.c(0xFFF0C9) : context.c(0xEFE2F6),
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: LwSvg(_icons[n.kind]!,
                    width: 19,
                    height: 19,
                    color: yellow
                        ? (context.isDark ? LwColors.yellow : const Color(0xFF795004))
                        : purple),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(n.title,
                              style: lwText(15,
                                  weight: n.unread ? FontWeight.w700 : FontWeight.w600,
                                  color: ink,
                                  height: 1.3)),
                        ),
                        const SizedBox(width: 8),
                        Text(time,
                            style: lwText(12,
                                weight: FontWeight.w500, color: soft, height: 1.3)),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(n.body, style: lwText(13, color: soft, height: 1.3)),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              SizedBox(
                width: 9,
                child: n.unread
                    ? const Padding(
                        padding: EdgeInsets.only(top: 6),
                        child: LwSvg('nt_dot', width: 9, height: 9),
                      )
                    : null,
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
              child: Row(
                children: [
                  _CircleButton(icon: 'chev_left_22', size: 22, onTap: widget.onBack, label: 'Back'),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text('Notifications',
                        style: lwText(18, weight: FontWeight.w700, color: ink, height: 1.3)),
                  ),
                  _CircleButton(
                      icon: 'nt_gear', size: 20, onTap: widget.onSettings, label: 'Settings'),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 40),
                children: [
                  if (widget.pushOff) ...[
                    Container(
                      padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(color: c.lavender, shape: BoxShape.circle),
                            alignment: Alignment.center,
                            child: LwSvg('icon_bell', width: 20, height: 20, color: purple),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Phone notifications are off',
                                    style: lwText(15, weight: FontWeight.w600, color: ink, height: 1.3)),
                                const SizedBox(height: 2),
                                Text('Turn them on to hear about decisions and payments.',
                                    style: lwText(13, color: soft, height: 1.3)),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          LwPressable(
                            onTap: widget.onTurnOn,
                            child: Container(
                              constraints: const BoxConstraints(minHeight: 36),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 6,
                              ),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: LwColors.yellow,
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: Text('Turn on',
                                  style: lwText(14,
                                      weight: FontWeight.w600,
                                      color: LwColors.darkInkOnYellow,
                                      height: 1.2)),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],
                  if (widget.notices.isNotEmpty)
                    Row(
                      children: [
                        Expanded(
                          child: Text('$unread unread',
                              style: lwText(14,
                                  weight: FontWeight.w500, color: purple, height: 1.3)),
                        ),
                        GestureDetector(
                          onTap: () {
                            setState(() {
                              for (final n in widget.notices) {
                                n.unread = false;
                              }
                            });
                            widget.onMarkAll?.call();
                          },
                          child: Text('Mark all as read',
                              style: lwText(14,
                                  weight: FontWeight.w600, color: purple, height: 1.3)),
                        ),
                      ],
                    ),
                  const SizedBox(height: 12),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        filter(NoticeFilter.all, 'All'),
                        const SizedBox(width: 6),
                        filter(NoticeFilter.money, 'Money'),
                        const SizedBox(width: 6),
                        filter(NoticeFilter.reminders, 'Reminders'),
                        const SizedBox(width: 6),
                        filter(NoticeFilter.account, 'Account'),
                      ],
                    ),
                  ),
                  if (shown.isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 120),
                      child: Column(
                        children: [
                          Container(
                            width: 84,
                            height: 84,
                            decoration: BoxDecoration(
                                color: context.c(0xEFE2F6), shape: BoxShape.circle),
                            alignment: Alignment.center,
                            child: LwSvg('nt_inbox', width: 36, height: 36, color: purple),
                          ),
                          const SizedBox(height: 18),
                          Text('Nothing here yet',
                              style: lwText(20, weight: FontWeight.w700, color: ink)),
                          const SizedBox(height: 8),
                          Text('Decisions, money sent and payment reminders will show here.',
                              textAlign: TextAlign.center,
                              style: lwText(14, color: soft, height: 1.35)),
                        ],
                      ),
                    ),
                  for (final e in groups.entries) ...[
                    const SizedBox(height: 12),
                    Text(e.key,
                        style: lwText(13, weight: FontWeight.w700, color: purple, height: 1.3)),
                    const SizedBox(height: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (final (i, n) in e.value.indexed) row(n, i == e.value.length - 1),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CircleButton extends StatelessWidget {
  const _CircleButton(
      {required this.icon, required this.size, required this.onTap, required this.label});

  final String icon;
  final double size;
  final VoidCallback onTap;
  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        child: LwPressable(
          onTap: onTap,
          child: Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(color: context.lw.surface, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: LwSvg(icon, width: size, height: size, color: context.lw.ink),
          ),
        ),
      );
}
