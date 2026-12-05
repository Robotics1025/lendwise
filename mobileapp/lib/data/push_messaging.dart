import 'dart:async';
import 'dart:convert';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart' show Color;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../core/router/deep_links.dart';
import 'firebase_setup.dart';
import 'phone_auth.dart';

/// Push notifications, behind an interface so tests and unconfigured builds use [NoPushMessaging].
abstract interface class PushMessaging {
  /// Starts listening. [open] receives the in-app route of a tapped notification,
  /// [received] runs for every message that arrives while the app is open, and
  /// [tokenChanged] runs whenever the device token is replaced.
  Future<void> start({
    required void Function(String route) open,
    required void Function() received,
    required void Function(String token) tokenChanged,
  });

  /// Whether the borrower has already allowed notifications.
  Future<bool> get permitted;

  /// Asks the system for permission. Returns whether it was granted.
  Future<bool> requestPermission();

  /// This device's push token, or null when push is unavailable.
  Future<String?> token();

  Future<void> deleteToken();
}

/// Does nothing. Used in tests and in builds without Firebase options.
class NoPushMessaging implements PushMessaging {
  const NoPushMessaging();

  @override
  Future<void> start({
    required void Function(String route) open,
    required void Function() received,
    required void Function(String token) tokenChanged,
  }) async {}

  @override
  Future<bool> get permitted async => false;

  @override
  Future<bool> requestPermission() async => false;

  @override
  Future<String?> token() async => null;

  @override
  Future<void> deleteToken() async {}
}

/// Firebase push only when this build carries Firebase options and is not a fake-SMS build.
PushMessaging defaultPushMessaging() =>
    firebaseConfigured && !fakeSmsEnabled && !kIsWeb
    ? FirebasePushMessaging()
    : const NoPushMessaging();

const _channel = AndroidNotificationChannel(
  'lendwise_updates',
  'Loan updates',
  description: 'Decisions, payouts, repayment reminders and receipts.',
  importance: Importance.high,
);

class FirebasePushMessaging implements PushMessaging {
  final _local = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  /// Starts Firebase; false when it cannot start, so push is skipped quietly.
  Future<bool> _firebase() async {
    if (_ready) return true;
    try {
      await ensureFirebase();
      _ready = true;
    } catch (error) {
      debugPrint('Push notifications are off: $error');
    }
    return _ready;
  }

  @override
  Future<void> start({
    required void Function(String route) open,
    required void Function() received,
    required void Function(String token) tokenChanged,
  }) async {
    if (!await _firebase()) return;
    void follow(Map<String, dynamic>? data) {
      final route = notificationRoute(data);
      if (route != null) open(route);
    }

    await _local.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@drawable/ic_stat_lendwise'),
      ),
      onDidReceiveNotificationResponse: (response) {
        final payload = response.payload;
        if (payload == null || payload.isEmpty) return;
        try {
          follow((jsonDecode(payload) as Map).cast<String, dynamic>());
        } on FormatException {
          return;
        }
      },
    );
    await _local
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.createNotificationChannel(_channel);

    final messaging = FirebaseMessaging.instance;
    FirebaseMessaging.onMessage.listen((message) {
      received();
      final notification = message.notification;
      if (notification == null) return;
      unawaited(
        _local.show(
          id: message.messageId.hashCode,
          title: notification.title,
          body: notification.body,
          payload: jsonEncode(message.data),
          notificationDetails: NotificationDetails(
            android: AndroidNotificationDetails(
              _channel.id,
              _channel.name,
              channelDescription: _channel.description,
              importance: Importance.high,
              priority: Priority.high,
              icon: 'ic_stat_lendwise',
              color: Color(0xFF22D172),
            ),
          ),
        ),
      );
    });
    FirebaseMessaging.onMessageOpenedApp.listen(
      (message) => follow(message.data),
    );
    // The API stores classic FCM registration tokens; the newer FID-based
    // register()/onRegistered flow needs a different send path on the server.
    // ignore: deprecated_member_use
    messaging.onTokenRefresh.listen(tokenChanged);
    final initial = await messaging.getInitialMessage();
    if (initial != null) follow(initial.data);
    final launch = await _local.getNotificationAppLaunchDetails();
    final payload = launch?.notificationResponse?.payload;
    if (launch?.didNotificationLaunchApp == true && payload != null) {
      try {
        follow((jsonDecode(payload) as Map).cast<String, dynamic>());
      } on FormatException {
        // A payload we did not write; nothing to open.
      }
    }
  }

  @override
  Future<bool> get permitted async {
    if (!await _firebase()) return false;
    final settings = await FirebaseMessaging.instance.getNotificationSettings();
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<bool> requestPermission() async {
    if (!await _firebase()) return false;
    final settings = await FirebaseMessaging.instance.requestPermission();
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<String?> token() async {
    if (!await _firebase()) return null;
    try {
      // ignore: deprecated_member_use
      return await FirebaseMessaging.instance.getToken();
    } catch (error) {
      debugPrint('No push token: $error');
      return null;
    }
  }

  @override
  Future<void> deleteToken() async {
    if (!await _firebase()) return;
    // ignore: deprecated_member_use
    await FirebaseMessaging.instance.deleteToken();
  }
}
