import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'data/phone_auth.dart';
import 'logic/sign_in_flow.dart';
import 'providers/app_state.dart';
import 'ui/auth/code_page.dart';
import 'ui/auth/phone_page.dart';
import 'ui/auth/pin_page.dart';
import 'ui/design/tokens.dart';
import 'ui/home/home_page.dart';
import 'ui/shell/app_shell.dart';
import 'ui/start/splash_page.dart';

/// Paths anyone can open without signing in.
bool isOpenPath(String path) =>
    path == '/' || path.startsWith('/auth') || path.startsWith('/legal');

/// Signed out: sign in. Signed in but locked: the splash unlocks first, then opens [location].
String? guard(AppState state, Uri location) {
  if (isOpenPath(location.path)) return null;
  if (!state.signedIn) return '/auth/phone';
  if (!state.unlocked) {
    state.pendingRoute = location.toString();
    return '/';
  }
  return null;
}

GoRouter createRouter(AppState state) {
  final flow = SignInFlow(defaultPhoneAuthentication());
  return GoRouter(
    initialLocation: '/',
    refreshListenable: state.lockChanges,
    redirect: (context, route) => guard(state, route.uri),
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => SplashPage(appState: state),
      ),
      GoRoute(
        path: '/auth/phone',
        builder: (_, _) => PhonePage(appState: state, flow: flow),
      ),
      GoRoute(
        path: '/auth/code',
        builder: (_, route) => CodePage(
          appState: state,
          flow: flow,
          alreadyVerified: route.uri.queryParameters['verified'] == '1',
        ),
      ),
      GoRoute(
        path: '/auth/pin',
        builder: (_, _) => PinPage(appState: state, flow: flow),
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => AppShell(navigationShell: shell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/home',
                builder: (_, _) => HomePage(appState: state),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/loans',
                builder: (_, _) => const _NotBuiltYet('Loans'),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/help',
                builder: (_, _) => const _NotBuiltYet('Help'),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/account',
                builder: (_, _) => const _NotBuiltYet('Account'),
              ),
            ],
          ),
        ],
      ),
    ],
    errorBuilder: (_, route) => _NotBuiltYet(route.uri.path),
  );
}

/// Placeholder while APP-REBUILD-001 is in progress; every one is replaced by its Figma screen.
class _NotBuiltYet extends StatelessWidget {
  final String name;
  const _NotBuiltYet(this.name);

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Lw.background,
    appBar: AppBar(backgroundColor: Lw.background, title: Text(name)),
    body: Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Text(
          '$name is being rebuilt from the Figma design.',
          textAlign: TextAlign.center,
          style: lwText(16, color: Lw.muted),
        ),
      ),
    ),
  );
}
