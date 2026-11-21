/// The in-app screen a notification or link points at, or null when it names none.
///
/// Only paths inside this app are followed: a route must start with a single `/`.
/// Links such as `lendwise://app/loans/1` become `/loans/1`. When there is no
/// route, a `loan_id` or `application_id` still leads somewhere useful.
String? notificationRoute(Map<String, dynamic>? data) {
  if (data == null) return null;
  final route = safeAppRoute(data['route']);
  if (route != null) return route;
  final loan = data['loan_id'];
  if (loan is String && _safeId.hasMatch(loan)) return '/loans/$loan';
  final application = data['application_id'];
  if (application is String && _safeId.hasMatch(application)) {
    return '/applications/$application';
  }
  return null;
}

final _safeId = RegExp(r'^[A-Za-z0-9_-]+$');

String? safeAppRoute(Object? raw) {
  if (raw is! String) return null;
  var value = raw.trim();
  if (value.startsWith('lendwise://app')) {
    value = value.substring('lendwise://app'.length);
    if (value.isEmpty) value = '/';
  }
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  final uri = Uri.tryParse(value);
  if (uri == null || uri.hasScheme || uri.hasAuthority) return null;
  final path = value.split(RegExp('[?#]')).first;
  if (path.split('/').any((part) => part == '..' || part == '.')) {
    return null;
  }
  return value;
}
