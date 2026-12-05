import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:lendwise_mobile/core/router/app_router.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

/// Every static path must resolve to its own route, never to a `:id` route declared earlier.
void main() {
  final router = AppRouter.createRouter(AppState());
  final config = router.configuration;

  String matched(String location) {
    final match = config.findMatch(Uri.parse(location));
    return match.matches.last.matchedLocation;
  }

  String pattern(String location) {
    final match = config.findMatch(Uri.parse(location));
    RouteMatchBase last = match.matches.last;
    while (last is ShellRouteMatch) {
      last = last.matches.last;
    }
    return (last.route as GoRoute).path;
  }

  test('starting a loan opens the amount screen, not loan details', () {
    expect(pattern('/loan/choose-amount'), '/loan/choose-amount');
    expect(pattern('/loan/offer'), '/loan/offer');
  });

  test('loan details live under /loans/:id', () {
    expect(pattern('/loans/abc'), '/loans/:id');
    expect(matched('/loans/abc'), '/loans/abc');
  });

  test('each path resolves to its intended route', () {
    const expected = {
      '/notifications': '/notifications',
      '/applications/app-1': '/applications/:id',
      '/transactions': '/transactions',
      '/credit/level': '/credit/level',
      '/loans': '/loans',
      '/loans/l-1/repay/waiting': 'repay/waiting',
      '/loans/l-1/receipt/p-1': 'receipt/:paymentId',
      '/loans/l-1/overdue': 'overdue',
      '/loans/l-1/payout-help': 'payout-help',
      '/legal': '/legal',
      '/legal/privacy': '/legal/privacy',
      '/legal/terms': '/legal/terms',
      '/legal/data-protection': '/legal/data-protection',
      '/legal/loan-agreement': '/legal/loan-agreement',
      '/profile/help': '/profile/help',
      '/profile/settings': '/profile/settings',
      '/dashboard/menu/applications': 'applications',
    };
    for (final MapEntry(key: location, value: route) in expected.entries) {
      expect(pattern(location), route, reason: location);
    }
  });

  test('loan sub-pages keep both ids', () {
    expect(pattern('/loans'), isNot('/loans/:id'));
    final match = config.findMatch(Uri.parse('/loans/l-9/receipt/p-3'));
    expect(match.pathParameters['id'], 'l-9');
    expect(match.pathParameters['paymentId'], 'p-3');
    expect(match.matches.last.matchedLocation, '/loans/l-9/receipt/p-3');
  });

  test('every signed-in area is protected', () {
    for (final path in [
      '/dashboard/home',
      '/notifications',
      '/applications/a',
      '/transactions',
      '/credit/level',
      '/loans',
      '/loans/l/overdue',
      '/profile/settings',
      '/kyc/documents',
    ]) {
      expect(isProtected(path), true, reason: path);
    }
    for (final path in ['/', '/auth/login', '/legal/privacy', '/help']) {
      expect(isProtected(path), false, reason: path);
    }
  });
}
