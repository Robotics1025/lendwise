import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'design/lw_colors.dart';
import 'design/lw_theme.dart';
import 'design/lw_widgets.dart';
import 'dart:io';

import 'flow/auth_flow.dart';
import 'flow/session.dart';
import 'flow/verify_flow.dart';
import 'screens/about/about_you_screens.dart';
import 'screens/about/family_contact_screen.dart';
import 'screens/home/home_model.dart';
import 'screens/verify/id_details_screen.dart';
import 'screens/verify/id_photo_screens.dart';
import 'screens/verify/payout_address_screens.dart';
import 'screens/verify/selfie_screen.dart';
import 'screens/verify/verify_intro_screens.dart';
import 'screens/verify/verify_result_screens.dart';
import 'screens/auth/account_screens.dart';
import 'screens/auth/code_screen.dart';
import 'screens/auth/phone_screen.dart';
import 'screens/auth/pin_screen.dart';
import 'screens/auth/referral_screen.dart';
import 'screens/home/home_screen.dart';
import 'screens/launch/splash_screen.dart';

/// Every screen change uses the prototype's dissolve and its duration.
CustomTransitionPage<void> _dissolve(GoRouterState state, Widget child,
        {int ms = 270}) =>
    CustomTransitionPage<void>(
      key: state.pageKey,
      child: child,
      transitionDuration: Duration(milliseconds: ms),
      reverseTransitionDuration: Duration(milliseconds: ms),
      transitionsBuilder: lwDissolve,
    );

GoRouter createRouter(AuthFlow flow, Session session, VerifyFlow verify) => GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          pageBuilder: (context, state) => _dissolve(
            state,
            SplashScreen(onDone: () => context.go('/signup')),
          ),
        ),
        GoRoute(
          path: '/signup',
          pageBuilder: (context, state) => _dissolve(
            state,
            PhoneScreen.signUp(
              flow: flow,
              onReferral: () => context.push('/signup/referral'),
              onTerms: () {},
              onPrivacy: () {},
              onContinue: () async {
                if (await flow.gateway.accountExists(flow.phone)) {
                  if (context.mounted) context.push('/login/pin');
                  return;
                }
                await flow.gateway.sendCode(flow.phone);
                if (context.mounted) context.push('/signup/code');
              },
            ),
          ),
          routes: [
            GoRoute(
              path: 'referral',
              pageBuilder: (context, state) => _dissolve(
                state,
                ms: 200,
                ReferralScreen(flow: flow, onDone: () => context.pop()),
              ),
            ),
            GoRoute(
              path: 'code',
              pageBuilder: (context, state) => _dissolve(
                state,
                CodeScreen(
                  flow: flow,
                  onBack: () => context.pop(),
                  onVerified: () => context.push('/signup/pin'),
                ),
              ),
            ),
            GoRoute(
              path: 'pin',
              pageBuilder: (context, state) => _dissolve(
                state,
                PinScreen.create(
                  onBack: () => context.pop(),
                  onSubmit: (pin) async {
                    flow.pin = pin;
                    context.go('/signup/creating');
                    return true;
                  },
                ),
              ),
            ),
          ],
        ),
        GoRoute(
          path: '/signup/creating',
          pageBuilder: (context, state) => _dissolve(
            state,
            CreatingAccountScreen(
              work: () => flow.gateway.createAccount(
                phone: flow.phone,
                pin: flow.pin,
                referralCode: flow.referralCode,
                marketingConsent: flow.marketingConsent,
              ),
              onDone: () {
                session.update(phone: flow.phone);
                context.go('/signup/done');
              },
              onError: (_) => context.go('/offline'),
            ),
          ),
        ),
        GoRoute(
          path: '/signup/done',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 250,
            AccountCreatedScreen(
              onContinue: () async {
                await showPermissionsSheet(context);
                if (context.mounted) context.go('/home');
              },
            ),
          ),
        ),
        GoRoute(
          path: '/login',
          pageBuilder: (context, state) => _dissolve(
            state,
            PhoneScreen.logIn(
              flow: flow,
              onBack: () => context.go('/signup'),
              onContinue: () => context.push('/login/pin'),
            ),
          ),
        ),
        GoRoute(
          path: '/login/pin',
          pageBuilder: (context, state) => _dissolve(
            state,
            PinScreen.enter(
              onBack: () => context.pop(),
              onSubmit: (pin) async {
                final ok =
                    await flow.gateway.logIn(phone: flow.phone, pin: pin);
                if (ok && context.mounted) {
                  session.update(phone: flow.phone);
                  context.go('/home');
                }
                return ok;
              },
            ),
          ),
        ),
        GoRoute(
          path: '/locked',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 220,
            AppLockedScreen(
              firstName: '',
              avatar: null,
              onFingerprint: () => context.go('/home'),
              onUsePin: () => context.go('/login/pin'),
            ),
          ),
        ),
        GoRoute(
          path: '/expired',
          pageBuilder: (context, state) => _dissolve(
            state,
            LwStateScreen(
              icon: 'icon_clock',
              badge: LwColors.warnAmber,
              title: 'Signed out for your safety',
              body:
                  'You were away for a while, so we signed you out. Sign in again to continue.',
              buttons: [
                LwButton(
                  label: 'Sign in',
                  kind: LwButtonKind.green,
                  height: 58,
                  radius: 29,
                  fontSize: 17,
                  onPressed: () => context.go('/login'),
                ),
              ],
            ),
          ),
        ),
        GoRoute(
          path: '/offline',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 220,
            LwStateScreen(
              icon: 'icon_wifi_off',
              badge: LwColors.offlineGrey,
              title: 'No internet connection',
              body:
                  'Check your data or Wi-Fi and try again. Your information is safe.',
              buttons: [
                LwButton(
                  label: 'Try again',
                  kind: LwButtonKind.green,
                  height: 58,
                  radius: 29,
                  fontSize: 17,
                  onPressed: () => context.go('/'),
                ),
              ],
            ),
          ),
        ),
        GoRoute(
          path: '/update',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 220,
            LwStateScreen(
              icon: 'icon_refresh',
              badge: LwColors.updateBlue,
              title: 'Update LendWise',
              body:
                  'A newer version is needed to keep your account secure. It only takes a minute.',
              buttons: [
                LwButton(
                  label: 'Update now',
                  kind: LwButtonKind.green,
                  height: 58,
                  radius: 29,
                  fontSize: 17,
                  onPressed: () => context.go('/home'),
                ),
                LwButton(
                  label: 'Later',
                  kind: LwButtonKind.outline,
                  height: 58,
                  radius: 29,
                  fontSize: 17,
                  onPressed: () => context.go('/home'),
                ),
              ],
            ),
          ),
        ),
        GoRoute(
          path: '/home',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 200,
            ListenableBuilder(
              listenable: session,
              builder: (context, _) => HomeScreen(
                view: session.home,
                name: session.fullName,
                onCta: () {
                  if (identical(session.home, HomeStates.verifyId)) {
                    context.push('/verify');
                  }
                },
              ),
            ),
          ),
        ),
        ..._verifyRoutes(session, verify),
        ..._aboutRoutes(session),
      ],
    );

void _help(BuildContext context) {
  if (GoRouter.of(context).configuration.findMatch(Uri.parse('/help')).isNotEmpty) {
    context.push('/help');
  }
}

/// K0 → K0b → ID1 → K1 → ID2/ID3 → K2 → K3 → K4 → selfie → K6 → K7 → K8.
List<RouteBase> _verifyRoutes(Session session, VerifyFlow v) => [
      GoRoute(
        path: '/verify',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 300,
          VerifyWhatYouNeedScreen(
            onBack: () => context.pop(),
            onHelp: () => _help(context),
            onStart: () => context.push('/verify/consent'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/consent',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 300,
          VerifyConsentScreen(
            onBack: () => context.pop(),
            onHelp: () => _help(context),
            onPrivacy: () {},
            onAgree: () => context.push('/verify/tips'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/tips',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 300,
          PhotoTipsScreen(
            onBack: () => context.pop(),
            onHelp: () => _help(context),
            onReady: () => context.push('/verify/front'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/front',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          IdCaptureScreen(
            title: 'Front of National ID',
            step: 1,
            prompt: 'Take a clear photo of the whole card.',
            onBack: () => context.pop(),
            onCaptured: (file) {
              v.front = File(file.path);
              v.reviewing = 'front';
              context.push('/verify/review');
            },
          ),
        ),
      ),
      GoRoute(
        path: '/verify/back',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          IdCaptureScreen(
            title: 'Back of National ID',
            step: 2,
            prompt: 'Take a clear photo of the whole card.',
            onBack: () => context.pop(),
            onCaptured: (file) {
              v.back = File(file.path);
              v.reviewing = 'back';
              context.push('/verify/review');
            },
          ),
        ),
      ),
      GoRoute(
        path: '/verify/review',
        pageBuilder: (context, state) {
          final photo = v.reviewing == 'front' ? v.front : v.back;
          return _dissolve(
            state,
            ms: 220,
            PhotoReviewScreen(
              photo: photo,
              onBack: () => context.pop(),
              onHelp: () => _help(context),
              onRetake: () => context.pop(),
              onUse: () async {
                if (photo == null) return;
                final read = await v.gateway.uploadIdPhoto(v.reviewing, photo);
                if (read != null) {
                  v.details = read;
                  v.prefilled = true;
                }
                if (!context.mounted) return;
                context.push(v.reviewing == 'front' ? '/verify/back' : '/verify/details');
              },
            ),
          );
        },
      ),
      GoRoute(
        path: '/verify/details',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          IdDetailsScreen(
            details: v.details,
            prefilled: v.prefilled,
            onBack: () async {
              if (await showLeaveSetupSheet(context) && context.mounted) {
                context.go('/home');
              }
            },
            onContinue: () => context.push(
                genderClashesWithNin(v.details.nin, v.details.gender)
                    ? '/verify/gender'
                    : '/verify/checking'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/gender',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          GenderCheckScreen(
            details: v.details,
            onBack: () => context.pop(),
            onHelp: () => _help(context),
            onSave: () => context.pushReplacement('/verify/checking'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/checking',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 420,
          CreatingAccountScreen(
            title: 'Checking your ID',
            titleSize: 24,
            body: 'We’re checking your National ID details with the registry.',
            work: () async {
              final r = await v.gateway.checkRegistry(v.details);
              if (r != RegistryResult.matched) throw r;
            },
            onDone: () => context.pushReplacement('/verify/selfie'),
            onError: (_) => context.pushReplacement('/verify/not-matched'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/not-matched',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          IdProblemScreen(
            icon: 'is_idcard',
            badge: const Color(0xFFE5484D),
            title: 'We could not verify your details',
            body:
                'The details you typed do not match the national ID registry. Please check them against your card.',
            checks: const [('Check', 'NIN and card number'), ('Also check', 'Date of birth')],
            primary: 'Fix details',
            onPrimary: () => context.pop(),
            secondary: 'Talk to us',
            onSecondary: () => _help(context),
            onBack: () => context.pop(),
            onHelp: () => _help(context),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/selfie',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          SelfieScreen(
            onBack: () => context.go('/verify/details'),
            onHelp: () => _help(context),
            onDone: (file) async {
              v.selfie = file;
              await v.gateway.uploadSelfie(file);
              if (context.mounted) context.push('/verify/payout');
            },
          ),
        ),
      ),
      GoRoute(
        path: '/verify/payout',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          PayoutNumberScreen(
            phone: session.phone,
            fullName: [v.details.givenName, v.details.surname]
                .where((s) => s.isNotEmpty)
                .map((s) => s[0] + s.substring(1).toLowerCase())
                .join(' '),
            onBack: () => context.pop(),
            onContinue: () => context.push('/verify/address'),
          ),
        ),
      ),
      GoRoute(
        path: '/verify/address',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          HomeAddressScreen(
            address: v.address,
            onBack: () => context.pop(),
            onContinue: () async {
              await v.gateway.submitProfile(address: v.address);
              session.update(
                fullName: [v.details.givenName, v.details.surname]
                    .where((s) => s.isNotEmpty)
                    .map((s) => s[0] + s.substring(1).toLowerCase())
                    .join(' '),
                home: HomeStates.idChecking,
              );
              if (context.mounted) context.go('/verify/done');
            },
          ),
        ),
      ),
      GoRoute(
        path: '/verify/done',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          IdVerifiedScreen(
            onContinue: () {
              if (GoRouter.of(context)
                  .configuration
                  .findMatch(Uri.parse('/about'))
                  .isNotEmpty) {
                context.go('/about');
              } else {
                context.go('/home');
              }
            },
          ),
        ),
      ),
    ];

final _aboutAnswers = <String, String>{};
final _familyContact = FamilyContact();

/// Q1 → Q2 → Q3 → FC1/FC3.
List<RouteBase> _aboutRoutes(Session session) => [
      for (final (i, page) in AboutPages.all.indexed)
        GoRoute(
          path: i == 0 ? '/about' : '/about/${i + 1}',
          pageBuilder: (context, state) => _dissolve(
            state,
            ms: 220,
            AboutYouScreen(
              page: page,
              step: i + 1,
              answers: _aboutAnswers,
              onBack: () => context.pop(),
              onNext: () =>
                  context.push(i == 2 ? '/about/family' : '/about/${i + 2}'),
            ),
          ),
        ),
      GoRoute(
        path: '/about/family',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 300,
          FamilyContactScreen(
            contact: _familyContact,
            onBack: () => context.pop(),
            onHelp: () => _help(context),
            onNext: () {
              session.update(home: HomeStates.idChecking);
              context.go('/home');
            },
          ),
        ),
      ),
    ];
