import 'package:go_router/go_router.dart';

import '../../providers/app_state.dart';
import '../../features/splash/splash_screen.dart';
import '../../features/auth/get_started_screen.dart';
import '../../features/auth/phone_sign_in_screen.dart';
import '../../features/auth/welcome_screen.dart';
import '../../features/dashboard/applications_screen.dart';
import '../../features/dashboard/credit_screen.dart';
import '../../features/dashboard/dashboard_shell.dart';
import '../../features/dashboard/home_screen.dart';
import '../../features/dashboard/menu_screen.dart';
import '../../features/dashboard/profile_screen.dart';
import '../../features/dashboard/invite_screen.dart';
import '../../features/dashboard/loan_widgets.dart';
import '../../features/dashboard/help_screen.dart';
import '../../features/dashboard/legal_screen.dart';
import '../../features/dashboard/security_screen.dart';
import '../../features/dashboard/settings_screen.dart';
import '../../features/kyc/credit_questions_screen.dart';
import '../../features/kyc/identity_submission_screen.dart';
import '../../features/loan_application/loan_amount_screen.dart';
import '../../features/loan_application/loan_offer_screen.dart';

class AppRouter {
  static GoRouter createRouter(AppState appState) {
    return GoRouter(
      initialLocation: '/',
      redirect: (context, state) {
        final path = state.uri.path;
        final protected =
            path.startsWith('/dashboard') ||
            path.startsWith('/loan') ||
            path.startsWith('/kyc') ||
            path.startsWith('/profile') ||
            path.startsWith('/invite') ||
            path == '/auth/welcome';
        if (!appState.signedIn && protected) return '/auth/login';
        return null;
      },
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => SplashScreen(appState: appState),
        ),
        GoRoute(
          path: '/auth/start',
          builder: (context, state) => const GetStartedScreen(),
        ),
        GoRoute(
          path: '/auth/login',
          builder: (context, state) => PhoneSignInScreen(appState: appState),
        ),
        GoRoute(
          path: '/auth/welcome',
          builder: (context, state) => WelcomeScreen(appState: appState),
        ),
        StatefulShellRoute.indexedStack(
          builder: (context, state, navigationShell) =>
              DashboardShell(navigationShell: navigationShell),
          branches: [
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/home',
                  builder: (context, state) => HomeScreen(appState: appState),
                ),
              ],
            ),
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/credit',
                  builder: (context, state) => CreditScreen(appState: appState),
                ),
              ],
            ),
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/menu',
                  builder: (context, state) => MenuScreen(appState: appState),
                  routes: [
                    GoRoute(
                      path: 'applications',
                      builder: (context, state) =>
                          ApplicationsScreen(appState: appState),
                    ),
                  ],
                ),
              ],
            ),
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/profile',
                  builder: (context, state) =>
                      ProfileScreen(appState: appState),
                ),
              ],
            ),
          ],
        ),
        GoRoute(
          path: '/profile/settings',
          builder: (context, state) => SettingsScreen(appState: appState),
        ),
        GoRoute(
          path: '/loans/:id',
          builder: (context, state) => LoanDetailsScreen(
            appState: appState,
            loanId: state.pathParameters['id']!,
          ),
        ),
        GoRoute(
          path: '/invite',
          builder: (context, state) => InviteScreen(appState: appState),
        ),
        GoRoute(
          path: '/profile/help',
          builder: (context, state) => const HelpScreen(),
        ),
        GoRoute(
          path: '/profile/privacy',
          builder: (context, state) =>
              const LegalScreen(title: 'Privacy policy'),
        ),
        GoRoute(
          path: '/profile/terms',
          builder: (context, state) =>
              const LegalScreen(title: 'Terms & conditions'),
        ),
        GoRoute(
          path: '/profile/security',
          builder: (context, state) => SecurityScreen(appState: appState),
        ),
        GoRoute(
          path: '/loan/choose-amount',
          builder: (context, state) => LoanAmountScreen(appState: appState),
        ),
        GoRoute(
          path: '/loan/offer',
          redirect: (context, state) =>
              state.extra is LoanOfferRequest ? null : '/dashboard/home',
          builder: (context, state) => LoanOfferScreen(
            appState: appState,
            request: state.extra! as LoanOfferRequest,
          ),
        ),
        GoRoute(
          path: '/kyc/questions',
          builder: (context, state) =>
              CreditQuestionsScreen(appState: appState),
        ),
        GoRoute(
          path: '/kyc/documents',
          builder: (context, state) =>
              IdentitySubmissionScreen(appState: appState),
        ),
      ],
    );
  }
}
