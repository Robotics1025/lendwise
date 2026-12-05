import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/core/router/app_router.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

void main() {
  group('navigation', () {
    setUp(() => FlutterSecureStorage.setMockInitialValues({}));

    Future<String> land(
      WidgetTester tester,
      String location,
      AppState state,
    ) async {
      final router = AppRouter.createRouter(state);
      router.go(location);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      final path = router.routeInformationProvider.value.uri.path;
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 1));
      router.dispose();
      return path;
    }

    testWidgets('a deep link while signed out goes to sign in', (tester) async {
      expect(
        await land(tester, '/loans/l-1/overdue', AppState()),
        '/auth/login',
      );
    });

    testWidgets('old paths redirect to their new homes', (tester) async {
      final state = AppState()..api.token = 'session';
      expect(await land(tester, '/profile/privacy', state), '/legal/privacy');
      expect(await land(tester, '/profile/terms', state), '/legal/terms');
      expect(
        await land(tester, '/applications', state),
        '/dashboard/menu/applications',
      );
    });
  });
}
