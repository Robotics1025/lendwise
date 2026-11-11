import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/router/deep_links.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';

/// "Today", "Yesterday" or a short date, in the phone's local time.
String dayLabel(DateTime when, DateTime now) {
  final day = DateTime(when.year, when.month, when.day);
  final today = DateTime(now.year, now.month, now.day);
  final difference = today.difference(day).inDays;
  if (difference == 0) return 'Today';
  if (difference == 1) return 'Yesterday';
  return shortDate(day.toIso8601String());
}

IconData _icon(Object? kind) {
  final value = '$kind';
  if (value.contains('repay') || value.contains('payment')) {
    return LucideIcons300.receiptText;
  }
  if (value.contains('payout') || value.contains('disburse')) {
    return LucideIcons300.send;
  }
  if (value.contains('overdue') || value.contains('reminder')) {
    return LucideIcons300.calendarClock;
  }
  if (value.contains('offer') || value.contains('application')) {
    return LucideIcons300.badgeCheck;
  }
  if (value.contains('identity') || value.contains('kyc')) {
    return LucideIcons300.idCard;
  }
  if (value.contains('limit')) return LucideIcons300.trendingUp;
  return LucideIcons300.bell;
}

class NotificationsScreen extends StatefulWidget {
  final AppState appState;
  final DateTime Function() clock;
  const NotificationsScreen({
    super.key,
    required this.appState,
    this.clock = DateTime.now,
  });

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  @override
  void initState() {
    super.initState();
    widget.appState.notifications.refresh();
  }

  void _open(Map<String, dynamic> item) {
    final id = item['id'];
    if (id is String) widget.appState.notifications.markRead(id);
    final route = notificationRoute(
      (item['data'] as Map?)?.cast<String, dynamic>(),
    );
    if (route != null) context.push(route);
  }

  Widget _item(Map<String, dynamic> item) {
    final unread = item['read_at'] == null;
    final when = DateTime.tryParse('${item['created_at']}')?.toLocal();
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: LwCard(
        key: ValueKey('notification-${item['id']}'),
        padding: const EdgeInsets.all(16),
        onTap: () => _open(item),
        color: unread ? null : context.lw.surfaceRaised,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CircleAvatar(
              radius: 21,
              backgroundColor: context.toneWash(Tone.positive),
              child: Icon(
                _icon(item['kind']),
                color: context.lw.brandGreenText,
                size: 20,
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${item['title'] ?? ''}',
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 16,
                      fontWeight: unread ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${item['body'] ?? ''}',
                    style: TextStyle(
                      color: context.lw.textMuted,
                      fontSize: 14,
                      height: 1.4,
                    ),
                  ),
                  if (when != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      '${when.hour.toString().padLeft(2, '0')}:${when.minute.toString().padLeft(2, '0')}',
                      style: TextStyle(
                        color: context.lw.textMuted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (unread)
              Semantics(
                label: 'Unread',
                child: Container(
                  key: const ValueKey('unread-dot'),
                  margin: const EdgeInsets.only(left: 8, top: 6),
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: context.lw.brandMint,
                    shape: BoxShape.circle,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final inbox = widget.appState.notifications;
    return ListenableBuilder(
      listenable: inbox,
      builder: (context, _) {
        final now = widget.clock();
        final groups = <String, List<Map<String, dynamic>>>{};
        for (final item in inbox.items) {
          final when = DateTime.tryParse('${item['created_at']}')?.toLocal();
          groups
              .putIfAbsent(
                when == null ? 'Earlier' : dayLabel(when, now),
                () => [],
              )
              .add(item);
        }
        return DetailPage(
          title: 'Notifications',
          onRefresh: inbox.refresh,
          actions: [
            if (inbox.unreadCount > 0)
              TextButton(
                onPressed: inbox.markAllRead,
                child: Text(
                  'Mark all read',
                  style: TextStyle(color: context.lw.brandGreenText),
                ),
              ),
          ],
          children: [
            if (inbox.error != null) ErrorLine(inbox.error),
            if (!inbox.loaded && inbox.loading)
              const Padding(
                padding: EdgeInsets.only(top: 60),
                child: LoadingView(),
              )
            else if (inbox.items.isEmpty)
              const EmptyState(
                icon: LucideIcons300.bellOff,
                title: 'No notifications yet',
                body: 'Decisions, payouts, reminders and receipts will appear here.',
              ),
            for (final entry in groups.entries) ...[
              Padding(
                padding: const EdgeInsets.only(top: 6, bottom: 10),
                child: Text(
                  entry.key,
                  style: TextStyle(
                    color: context.lw.textMuted,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              for (final item in entry.value) _item(item),
            ],
            if (inbox.nextCursor != null)
              TextButton(
                onPressed: inbox.loading ? null : inbox.loadMore,
                child: Text(
                  'Show older',
                  style: TextStyle(color: context.lw.brandGreenText),
                ),
              ),
          ],
        );
      },
    );
  }
}
