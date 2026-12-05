import 'dart:ui' show Color;

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../screens/notifications/notifications_screen.dart';

/// Phone notifications from section 22. The lock screen only shows a general
/// line; details stay inside the app until the phone is unlocked.
abstract interface class Push {
  Future<void> init(void Function(String route) onOpen);
  Future<void> requestPermission();
  Future<void> show(NoticeKind kind, {String? route});
}

/// Text and destination for each event, from the Figma lock-screen frames.
(String, String, String) pushContent(NoticeKind kind) => switch (kind) {
      NoticeKind.identity => (
          'Account update',
          'Open LendWise to see your verification update.',
          '/home',
        ),
      NoticeKind.offer => ('Request update', 'Open LendWise to see what’s next.', '/offer'),
      NoticeKind.reminder => (
          'A reminder from LendWise',
          'Open the app to see your reminder.',
          '/loans',
        ),
      _ => ('Account update', 'Open LendWise to view a new update.', '/loans'),
    };

class LocalPush implements Push {
  final _plugin = FlutterLocalNotificationsPlugin();
  var _id = 0;
  var _ready = false;

  static const _channel = AndroidNotificationDetails(
    'lendwise_updates',
    'LendWise updates',
    channelDescription: 'Decisions, money sent and payment reminders',
    importance: Importance.high,
    priority: Priority.high,
    icon: 'ic_stat_lendwise',
    color: Color(0xFF662589),
    visibility: NotificationVisibility.private,
  );

  @override
  Future<void> init(void Function(String route) onOpen) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _plugin.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('ic_stat_lendwise'),
        ),
        onDidReceiveNotificationResponse: (r) {
          final route = r.payload;
          if (route != null && route.isNotEmpty) onOpen(route);
        },
      );
      _ready = true;
      final launch = await _plugin.getNotificationAppLaunchDetails();
      final route = launch?.notificationResponse?.payload;
      if ((launch?.didNotificationLaunchApp ?? false) && route != null) onOpen(route);
    } catch (e) {
      debugPrint('LendWise push init failed: $e');
    }
  }

  @override
  Future<void> requestPermission() async {
    if (!_ready) return;
    await _plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.requestNotificationsPermission();
  }

  @override
  Future<void> show(NoticeKind kind, {String? route}) async {
    if (!_ready) return;
    final (title, body, to) = pushContent(kind);
    await _plugin.show(
      id: _id++,
      title: title,
      body: body,
      notificationDetails: const NotificationDetails(android: _channel),
      payload: route ?? to,
    );
  }
}

/// Used in tests and where notifications are not available.
class NoPush implements Push {
  @override
  Future<void> init(void Function(String route) onOpen) async {}
  @override
  Future<void> requestPermission() async {}
  @override
  Future<void> show(NoticeKind kind, {String? route}) async {}
}
