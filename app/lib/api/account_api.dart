import 'credit_api.dart';

/// How the borrower wants to hear from LendWise (`/v1/me/notification-preferences`).
class NotificationPrefs {
  const NotificationPrefs({
    required this.push,
    required this.sms,
    required this.email,
    required this.marketing,
  });

  final bool push;
  final bool sms;
  final bool email;
  final bool marketing;

  factory NotificationPrefs.fromJson(Map<dynamic, dynamic> j) => NotificationPrefs(
        push: j['push'] != false,
        sms: j['sms'] != false,
        email: j['email'] != false,
        marketing: j['marketing'] == true,
      );

  NotificationPrefs copyWith({bool? push, bool? sms, bool? email, bool? marketing}) =>
      NotificationPrefs(
        push: push ?? this.push,
        sms: sms ?? this.sms,
        email: email ?? this.email,
        marketing: marketing ?? this.marketing,
      );

  Map<String, Object> toJson() => {'push': push, 'sms': sms, 'email': email, 'marketing': marketing};
}

/// Account settings that live on the server: notification choices and data-rights requests.
class AccountApi {
  const AccountApi(this.api);

  final CreditApi api;

  Future<NotificationPrefs> preferences() async => NotificationPrefs.fromJson(
        await api.request('GET', '/v1/me/notification-preferences') as Map,
      );

  Future<NotificationPrefs> savePreferences(NotificationPrefs prefs) async =>
      NotificationPrefs.fromJson(
        await api.request('PUT', '/v1/me/notification-preferences', body: prefs.toJson()) as Map,
      );

  /// Files a data-rights request (ADR 0013). [kind] is "access", "deletion" or "correction".
  Future<void> requestData(String kind, {String? details}) => api.request(
        'POST',
        '/v1/me/data-requests',
        idempotent: true,
        body: {'kind': kind, if (details != null && details.trim().isNotEmpty) 'details': details.trim()},
      );
}
