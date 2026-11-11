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
    final last = match.matches.last;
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
}
