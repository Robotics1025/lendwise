import 'package:go_router/go_router.dart';

import '../../ui/home/home_page.dart';
import '../../ui/shell/app_shell.dart';

import '../../providers/app_state.dart';
import '../../features/splash/splash_screen.dart';
import '../../features/applications/offer_review_screen.dart';
import '../../features/auth/get_started_screen.dart';
import '../../features/auth/phone_sign_in_screen.dart';
import '../../features/auth/welcome_screen.dart';
import '../../features/credit/credit_level_screen.dart';
import '../../features/dashboard/applications_screen.dart';
import '../../features/dashboard/menu_screen.dart';
import '../../features/dashboard/payment_methods_screen.dart';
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
import '../../features/loans/loan_screens.dart';
import '../../features/notifications/notifications_screen.dart';
import '../../features/repayment/repay_flow_screen.dart';
import '../../features/repayment/repayment_screens.dart';
import '../../features/support/help_chat.dart';
import '../../features/support/support_screens.dart';

/// Paths that need a signed-in borrower. `/loan` also covers `/loans`.
const protectedPrefixes = [
  '/dashboard',
  '/loan',
  '/kyc',
  '/profile',
  '/invite',
  '/notifications',
  '/applications',
  '/transactions',
  '/credit',
  '/support',
];

bool isProtected(String path) =>
    path == '/auth/welcome' ||
    protectedPrefixes.any(
      (prefix) => path == prefix || path.startsWith(prefix),
    );

/// Where a request for [location] really goes. Signed out: sign in. Signed in but behind the
/// biometric lock: the lock screen (`/`), keeping [location] to open once unlocked.
String? guardRedirect(AppState appState, Uri location) {
  if (!isProtected(location.path)) return null;
  if (!appState.signedIn) return '/auth/login';
  if (!appState.unlocked) {
    appState.pendingRoute = location.toString();
    return '/';
  }
  return null;
}

class AppRouter {
  static GoRouter createRouter(AppState appState) {
    return GoRouter(
      initialLocation: '/',
      // Re-check the current page when the lock closes (back from the background).
      refreshListenable: appState.lockChanges,
      redirect: (context, state) => guardRedirect(appState, state.uri),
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
        // Figma floating navigation: Home, Loans, Help, Account.
        StatefulShellRoute.indexedStack(
          builder: (context, state, navigationShell) =>
              AppShell(navigationShell: navigationShell),
          branches: [
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/home',
                  builder: (context, state) => HomePage(appState: appState),
                ),
              ],
            ),
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/loans',
                  builder: (context, state) => LoansScreen(appState: appState),
                ),
              ],
            ),
            StatefulShellBranch(
              routes: [
                GoRoute(
                  path: '/dashboard/help',
                  builder: (context, state) => SupportTab(appState: appState),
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
        // The Credit tab became Help; old links land on Home.
        GoRoute(
          path: '/dashboard/credit',
          redirect: (context, state) => '/dashboard/home',
        ),
        GoRoute(
          path: '/support/new',
          redirect: (context, state) => '/dashboard/help',
        ),
        GoRoute(
          path: '/support/history',
          builder: (context, state) => SupportHistoryScreen(appState: appState),
        ),
        GoRoute(
          path: '/support/tickets/:id',
          builder: (context, state) => TicketChatScreen(
            appState: appState,
            ticketId: state.pathParameters['id']!,
          ),
        ),
        GoRoute(
          path: '/profile/settings',
          builder: (context, state) => SettingsScreen(appState: appState),
        ),
        GoRoute(
          path: '/notifications',
          builder: (context, state) => NotificationsScreen(appState: appState),
        ),
        GoRoute(
          path: '/applications',
          redirect: (context, state) => '/dashboard/menu/applications',
        ),
        GoRoute(
          path: '/applications/:id',
          builder: (context, state) => OfferReviewScreen(
            appState: appState,
            applicationId: state.pathParameters['id']!,
          ),
        ),
        GoRoute(
          path: '/transactions',
          builder: (context, state) => TransactionsScreen(appState: appState),
        ),
        GoRoute(path: '/credit', redirect: (context, state) => '/credit/level'),
        GoRoute(
          path: '/credit/level',
          builder: (context, state) => CreditLevelScreen(appState: appState),
        ),
        // Static /loans paths first, then /loans/:id and its sub-pages.
        GoRoute(
          path: '/loans',
          builder: (context, state) => LoansScreen(appState: appState),
        ),
        GoRoute(
          path: '/loans/:id',
          builder: (context, state) => LoanDetailsScreen(
            appState: appState,
            loanId: state.pathParameters['id']!,
          ),
          routes: [
            GoRoute(
              path: 'repay',
              builder: (context, state) => RepayFlowScreen(
                appState: appState,
                loanId: state.pathParameters['id']!,
              ),
            ),
            GoRoute(
              path: 'repay/waiting',
              builder: (context, state) => RepayWaitingScreen(
                appState: appState,
                loanId: state.pathParameters['id']!,
                paymentId: state.uri.queryParameters['payment'],
              ),
            ),
            GoRoute(
              path: 'receipt/:paymentId',
              builder: (context, state) => ReceiptScreen(
                appState: appState,
                loanId: state.pathParameters['id']!,
                paymentId: state.pathParameters['paymentId']!,
              ),
            ),
            GoRoute(
              path: 'overdue',
              builder: (context, state) => OverdueScreen(
                appState: appState,
                loanId: state.pathParameters['id']!,
              ),
            ),
            GoRoute(
              path: 'payout-help',
              builder: (context, state) => PayoutHelpScreen(
                appState: appState,
                loanId: state.pathParameters['id']!,
              ),
            ),
          ],
        ),
        GoRoute(
          path: '/invite',
          builder: (context, state) => InviteScreen(appState: appState),
        ),
        GoRoute(
          path: '/profile/help',
          builder: (context, state) => const HelpScreen(),
        ),
        GoRoute(path: '/help', redirect: (context, state) => '/profile/help'),
        GoRoute(
          path: '/profile/privacy',
          redirect: (context, state) => LegalDocument.privacy.route,
        ),
        GoRoute(
          path: '/profile/terms',
          redirect: (context, state) => LegalDocument.terms.route,
        ),
        GoRoute(
          path: '/legal',
          builder: (context, state) => const LegalIndexScreen(),
        ),
        for (final document in LegalDocument.values)
          GoRoute(
            path: document.route,
            builder: (context, state) => LegalScreen(document: document),
          ),
        GoRoute(
          path: '/profile/payment-methods',
          builder: (context, state) => PaymentMethodsScreen(appState: appState),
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
