import 'package:flutter/foundation.dart';

import '../data/credit_api.dart';

/// The borrower's notification inbox. Until the API offers it (404), the inbox is simply empty.
class NotificationsState extends ChangeNotifier {
  final CreditApi api;
  NotificationsState(this.api);

  List<Map<String, dynamic>> items = [];
  String? nextCursor;
  int unreadCount = 0;
  bool loaded = false;
  bool loading = false;
  String? error;

  Future<void> refresh() async {
    if (loading || api.token == null) return;
    loading = true;
    error = null;
    notifyListeners();
    try {
      final page = await api.request('GET', '/v1/me/notifications');
      _apply(page as Map<String, dynamic>, replace: true);
    } on ApiException catch (failure) {
      if (failure.status == 404) {
        items = [];
        nextCursor = null;
        unreadCount = 0;
      } else {
        error = failure.message;
      }
    } catch (_) {
      error = 'Check your connection and try again.';
    } finally {
      loading = false;
      loaded = true;
      notifyListeners();
    }
  }

  Future<void> loadMore() async {
    final cursor = nextCursor;
    if (cursor == null || loading) return;
    loading = true;
    notifyListeners();
    try {
      final page = await api.request(
        'GET',
        '/v1/me/notifications?cursor=${Uri.encodeQueryComponent(cursor)}',
      );
      _apply(page as Map<String, dynamic>, replace: false);
    } catch (failure) {
      error = '$failure';
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  void _apply(Map<String, dynamic> page, {required bool replace}) {
    final fresh = (page['items'] as List? ?? const [])
        .cast<Map<String, dynamic>>();
    items = replace ? fresh : [...items, ...fresh];
    nextCursor = page['next_cursor'] as String?;
    unreadCount =
        page['unread_count'] as int? ??
        items.where((item) => item['read_at'] == null).length;
  }

  /// Marks one notification read here at once; the server is told in the background.
  Future<void> markRead(String id) async {
    final index = items.indexWhere((item) => item['id'] == id);
    if (index < 0 || items[index]['read_at'] != null) return;
    items = [...items]
      ..[index] = {
        ...items[index],
        'read_at': DateTime.now().toUtc().toIso8601String(),
      };
    if (unreadCount > 0) unreadCount--;
    notifyListeners();
    try {
      await api.request('POST', '/v1/me/notifications/$id/read');
    } catch (_) {
      // Reading is a convenience; the next refresh shows the server's view.
    }
  }

  Future<void> markAllRead() async {
    final now = DateTime.now().toUtc().toIso8601String();
    items = [
      for (final item in items)
        item['read_at'] == null ? {...item, 'read_at': now} : item,
    ];
    unreadCount = 0;
    notifyListeners();
    try {
      await api.request('POST', '/v1/me/notifications/read-all');
    } catch (_) {
      // As above: the next refresh corrects any difference.
    }
  }

  void clear() {
    items = [];
    nextCursor = null;
    unreadCount = 0;
    loaded = false;
    error = null;
    notifyListeners();
  }
}
