import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:go_router/go_router.dart';

import 'design/lw_colors.dart';
import 'design/lw_text.dart';
import 'design/lw_theme.dart';
import 'design/lw_feedback.dart';
import 'design/lw_widgets.dart';

import 'dart:io';

import 'data/mobile_money.dart';
import 'flow/auth_flow.dart';
import 'flow/borrow_flow.dart';
import 'screens/borrow/borrow_screens.dart';
import 'screens/borrow/borrow_status_screens.dart';
import 'screens/borrow/offer_screens.dart';
import 'screens/checks/check_status_screen.dart';
import 'screens/repay/celebration_screen.dart';
import 'flow/session.dart';
import 'flow/verify_flow.dart';
import 'screens/about/about_you_screens.dart';
import 'screens/account/account_screens.dart';
import 'screens/account/level_screen.dart';
import 'screens/about/family_contact_screen.dart';
import 'api/account_api.dart';
import 'api/credit_api.dart' show ApiException;
import 'api/backend.dart';
import 'api/assistant_api.dart';
import 'api/deep_links.dart';
import 'api/biometric.dart';
import 'flow/home_live.dart';
import 'flow/id_reader.dart';
import 'flow/onboarding_progress.dart';
import 'api/support_api.dart';
import 'screens/help/live_chat_screen.dart';
import 'api/sync.dart';
import 'screens/ai/ask_screens.dart';
import 'screens/verify/verify_status_screen.dart';
import 'screens/help/help_screens.dart';
import 'screens/home/home_model.dart';
import 'screens/legal/legal_screens.dart';
import 'screens/notifications/notifications_screen.dart';
import 'screens/loans/loans_screens.dart';
import 'screens/repay/repay_sheet.dart';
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
CustomTransitionPage<void> _dissolve(
  GoRouterState state,
  Widget child, {
  int ms = 270,
}) => CustomTransitionPage<void>(
  key: state.pageKey,
  child: child,
  transitionDuration: Duration(milliseconds: ms),
  reverseTransitionDuration: Duration(milliseconds: ms),
  transitionsBuilder: lwDissolve,
);

GoRouter createRouter(
  AuthFlow flow,
  Session session,
  VerifyFlow verify,
  BorrowFlow borrow, {
  Backend? backend,
  Future<bool>? restored,
}) {
  Future<void>? inFlightSync;
  Future<void> startSync({bool redirectOnUnauthorized = false}) {
    if (backend == null) return Future.value();
    final existing = inFlightSync;
    if (existing != null) return existing;
    final future = () async {
      try {
        await syncSession(session, backend);
      } on ApiException catch (e) {
        if (e.status == 401 || e.status == 403) {
          await backend.clear();
          if (redirectOnUnauthorized) {
            final ctx = lwNavigatorKey.currentContext;
            if (ctx != null && ctx.mounted) GoRouter.of(ctx).go('/expired');
          }
        }
      } catch (_) {}
    }();
    inFlightSync = future;
    future.whenComplete(() {
      if (identical(inFlightSync, future)) inFlightSync = null;
    });
    return future;
  }

  if (backend != null && restored != null) {
    unawaited(
      restored.then((signedIn) {
        if (signedIn) unawaited(startSync(redirectOnUnauthorized: true));
      }),
    );
  }

  return GoRouter(
  navigatorKey: lwNavigatorKey,
  initialLocation: '/',
  routes: [
    GoRoute(
      path: '/',
      pageBuilder: (context, state) =>
          _dissolve(state, SplashScreen(
            onDone: () async {
              final signedIn = await (restored ?? Future.value(false));
              if (signedIn && backend != null) {
                session.fingerprint =
                    await backend.fingerprintOn() && await biometricAvailable();
                unawaited(startSync(redirectOnUnauthorized: true));
              }
              if (context.mounted) context.go(signedIn ? '/locked' : '/signup');
            },
          )),
    ),
    GoRoute(
      path: '/signup',
      pageBuilder: (context, state) => _dissolve(
        state,
        PhoneScreen.signUp(
          flow: flow,
          onReferral: () => context.push('/signup/referral'),
          onTerms: () => context.push('/legal/terms'),
          onPrivacy: () => context.push('/legal/privacy'),
          onContinue: () => _sendCode(context, flow),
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
              onVerified: () async {
                final known = await flow.gateway.hasPin();
                if (context.mounted) context.push(known ? '/login/pin' : '/signup/pin');
              },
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
                if (PinScreen.isWeak(pin)) return false;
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
          onDone: () async {
            session.update(
              phone: flow.phone,
              referralCode: backend == null ? 'LW-DEMO26' : null,
            );
            if (backend != null) {
              try {
                await syncSession(session, backend);
              } catch (_) {}
            }
            if (context.mounted) context.go('/signup/done');
          },
          // Only a real network failure is "no internet". When the server answered
          // (a refused PIN, an expired SMS code, an unknown invite code), say why and go back.
          onError: (e) {
            if (e is ApiException && e.status != null) {
              final messenger = ScaffoldMessenger.maybeOf(context);
              context.go(
                e.status == 401 ||
                        e.code == 'invalid_phone_token' ||
                        e.code == 'invalid_referral_code'
                    ? '/signup'
                    : '/signup/pin',
              );
              messenger?.showSnackBar(
                SnackBar(
                  content: Text(
                    e.code == 'invalid_phone_token'
                        ? 'Your SMS code expired. Enter your number again.'
                        : e.message,
                  ),
                ),
              );
            } else {
              context.go('/offline');
            }
          },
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
            if (await showPermissionsSheet(context) == true) {
              // Android's own pop-ups: notifications (Android 13+), then location.
              await session.push.requestPermission();
              if (backend != null && await backend.push.requestPermission()) {
                await backend.registerDevice();
              }
              await _askLocation();
            }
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
          onContinue: () => _sendCode(context, flow),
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
            final bool ok;
            try {
              ok = await flow.gateway.logIn(phone: flow.phone, pin: pin);
            } catch (e) {
              if (context.mounted) {
                lwToast(context, '$e', success: false);
              }
              return false;
            }
            if (ok && context.mounted) {
              if (backend != null) {
                final syncFuture = !session.live ? startSync() : Future<void>.value();
                if (context.mounted) {
                  await lwDone(
                    context,
                    'Signed in',
                    'Welcome back to LendWise.',
                    autoClose: const Duration(milliseconds: 1200),
                  );
                }
                await syncFuture;
                if (!backend.signedIn) {
                  if (context.mounted) context.go('/expired');
                  return ok;
                }
                unawaited(() async {
                  try {
                    if (!await backend.push.permitted) {
                      await session.push.requestPermission();
                      if (await backend.push.requestPermission()) {
                        await backend.registerDevice();
                      }
                    }
                  } catch (_) {}
                }());
              } else {
                session.update(phone: flow.phone);
                if (context.mounted) {
                  await lwDone(
                    context,
                    'Signed in',
                    'Welcome back to LendWise.',
                    autoClose: const Duration(milliseconds: 1200),
                  );
                }
              }
              if (context.mounted) context.go('/home');
            }
            return ok;
          },
        ),
      ),
    ),
    GoRoute(
      path: '/locked',
      // Without fingerprint unlock turned on, the PIN is the way in.
      redirect: (context, state) => session.fingerprint ? null : '/login/pin',
      pageBuilder: (context, state) => _dissolve(
        state,
        ms: 220,
        AppLockedScreen(
          firstName: session.firstName,
          avatar: session.avatar,
          onFingerprint: () async {
            if (await confirmBiometric('Unlock LendWise') && context.mounted) {
              if (backend != null && !session.live) {
                await startSync();
                if (!backend.signedIn) {
                  if (context.mounted) context.go('/expired');
                  return;
                }
              }
              if (context.mounted) context.go('/home');
            }
          },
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
          body: 'You were away for a while, so we signed you out. Sign in again to continue.',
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
          body: 'Check your data or Wi-Fi and try again. Your information is safe.',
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
          body: 'A newer version is needed to keep your account secure. It only takes a minute.',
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
        _HomeRouteHost(
          session: session,
          backend: backend,
          builder: (context) => HomeScreen(
            view: liveHome(session),
            name: session.fullName,
            avatar: session.avatar,
            verified: session.idConfirmed,
            unread: session.unreadNotices,
            onBell: () => context.push('/notifications'),
            onSeeAll: () => context.push('/loans/activity'),
            onLevel: () => context.push('/account/level'),
            onQuick: (i) async {
              switch (i) {
                case 0:
                  await _startBorrow(context, session, borrow);
                case 1:
                  final h = session.home;
                  if (identical(h, HomeStates.loanActive) || identical(h, HomeStates.paymentLate)) {
                    await _repay(context, session);
                  }
                case 2:
                  context.push('/account/level');
                case 3:
                  context.push('/account/invite');
              }
            },
            onCta: () async {
              final home = session.home;
              if (identical(home, HomeStates.idChecking)) {
                context.push('/verify/status');
              } else if (identical(home, HomeStates.verifyId)) {
                await _resumeOnboarding(context, session, verify);
              } else if (identical(home, HomeStates.ready)) {
                await _startBorrow(context, session, borrow);
              } else if (identical(home, HomeStates.requestChecking)) {
                context.push('/borrow/status');
              } else if (identical(home, HomeStates.moneyOnWay)) {
                context.push('/loans');
              } else if (identical(home, HomeStates.notSent)) {
                await _showPayoutNotSentSheet(context, session, borrow);
              } else if (identical(home, HomeStates.offerReady)) {
                context.push('/offer');
              } else if (identical(home, HomeStates.loanActive) ||
                  identical(home, HomeStates.paymentLate)) {
                await _repay(context, session);
              }
            },
          ),
        ),
      ),
    ),
    ..._verifyRoutes(session, verify),
    ..._aboutRoutes(session, verify),
    ..._borrowRoutes(session, borrow),
    ..._offerRoutes(session, borrow),
    ..._loanRoutes(session),
    ..._accountRoutes(session, flow.gateway, backend),
    ..._supportRoutes(session, borrow),
    ..._aiRoutes(session),
    ..._applicationRoutes(session, borrow),
    ..._legacyRedirectRoutes(),
  ],
);
}

/// Shown on Settings; keep in step with `version:` in pubspec.yaml.
const _appVersion = '1.0.0';

/// Files a data-rights request; says why when it fails. True when the server accepted it.
Future<bool> _dataRequest(BuildContext context, String kind) async {
  final b = activeBackend;
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (b == null) {
    messenger?.showSnackBar(const SnackBar(content: Text('Connect to the internet and try again.')));
    return false;
  }
  try {
    await AccountApi(b.api).requestData(kind);
    if (context.mounted) lwToast(context, 'Request sent. We will reply by email or SMS.');
    return true;
  } catch (e) {
    messenger?.showSnackBar(SnackBar(
      content: Text(e is ApiException ? e.message : 'Could not send your request. Try again.'),
    ));
    return false;
  }
}

void _help(BuildContext context) {
  if (GoRouter.of(context).configuration
      .findMatch(Uri.parse('/help'))
      .isNotEmpty) {
    context.push('/help');
  }
}

/// Guides a borrower whose payout failed: ask AI & contact admin, request again, or message admin.
Future<void> _showPayoutNotSentSheet(
  BuildContext context,
  Session session,
  BorrowFlow borrow,
) async {
  final loan = session.activeLoan;
  final body = loan == null
      ? 'We couldn’t send your payout. You owe nothing on this loan, and your borrowing level stays the same.'
      : 'We couldn’t send UGX ${ugx(loan.amount)} to ${loan.payoutLabel} (${loan.shortRef}). '
          'You owe nothing on this loan, and your borrowing level stays the same.';
  final choice = await showLwSheet<String>(context, (ctx) {
    final c = ctx.lw;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(22, 21, 22, 19),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Your payout was not sent',
            textAlign: TextAlign.center,
            style: lwText(22, weight: FontWeight.w700, color: c.ink),
          ),
          const SizedBox(height: 12),
          Text(
            body,
            textAlign: TextAlign.center,
            style: lwText(14, color: c.inkSoft, height: 1.4),
          ),
          const SizedBox(height: 20),
          LwButton(
            label: 'Ask AI & contact admin',
            height: 48,
            onPressed: () => Navigator.of(ctx).pop('assistant'),
          ),
          const SizedBox(height: 8),
          LwButton(
            label: 'Request a new loan',
            kind: LwButtonKind.secondary,
            height: 44,
            onPressed: () => Navigator.of(ctx).pop('borrow'),
          ),
          const SizedBox(height: 8),
          LwButton(
            label: 'Message admin directly',
            kind: LwButtonKind.sheetSecondary,
            height: 38,
            onPressed: () => Navigator.of(ctx).pop('chat'),
          ),
        ],
      ),
    );
  });
  if (!context.mounted || choice == null) return;
  switch (choice) {
    case 'assistant':
      context.push('/help?topic=payout_failed');
    case 'borrow':
      await _startBorrow(context, session, borrow);
    case 'chat':
      context.push('/help/chat');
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
        onStart: () => _resumeOnboarding(context, session, v, fromStart: true),
      ),
    ),
  ),
  GoRoute(
    path: '/verify/status',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          final stage = switch (_idState(session)) {
            IdState.notStarted => VerifyStage.notStarted,
            IdState.pending => VerifyStage.checking,
            IdState.confirmed => VerifyStage.verified,
            IdState.rejected => VerifyStage.rejected,
          };
          return VerifyStatusScreen(
            stage: stage,
            submittedAt: session.identitySubmittedAt,
            decidedAt: session.identityDecidedAt,
            reason: session.identityRejection,
            onBack: () => context.canPop() ? context.pop() : context.go('/home'),
            onPrimary: () => switch (stage) {
              VerifyStage.notStarted || VerifyStage.rejected => _resumeOnboarding(context, session, v),
              _ => context.go('/home'),
            },
            onSecondary: () => switch (stage) {
              VerifyStage.notStarted => context.go('/home'),
              VerifyStage.verified => context.push('/account/details'),
              _ => _help(context),
            },
          );
        },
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
        onPrivacy: () => context.push('/legal/privacy'),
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
            // Read the card on the phone, then upload the photo.
            final lines = await _idReader.lines(photo.path);
            if (fillIdDetails(v.details, lines)) v.prefilled = true;
            await v.gateway.uploadIdPhoto(v.reviewing, photo);
            if (!context.mounted) return;
            context.push(
              v.reviewing == 'front' ? '/verify/back' : '/verify/details',
            );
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
              : '/verify/checking',
        ),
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
        body: 'The details you typed do not match the national ID registry. Please check them against your card.',
        checks: const [
          ('Check', 'NIN and card number'),
          ('Also check', 'Date of birth'),
        ],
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
          // The selfie becomes the profile photo until the borrower picks another (ADR 0037).
          final b = activeBackend;
          if (b != null && session.avatar == null) {
            unawaited(() async {
              try {
                await b.uploadAvatar(file.path);
                await syncSession(session, b);
              } catch (_) {}
            }());
          }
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
          if (GoRouter.of(context).configuration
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
List<RouteBase> _aboutRoutes(Session session, VerifyFlow v) => [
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
        onNext: () async {
          try {
            await lwWorking(
              context,
              'Sending your details…',
              () => v.gateway.submitForReview(
                details: v.details,
                phone: session.phone,
                answers: _aboutAnswers,
                contact: _familyContact,
              ),
            );
          } catch (e) {
            if (context.mounted) await lwFailed(context, 'Could not send', '$e');
            return;
          }
          await onboardingProgress.clear();
          session.update(home: HomeStates.idChecking);
          if (!context.mounted) return;
          await lwDone(
            context,
            'You are all set',
            'We have your details and are checking your ID now. We will send you a notification as soon as it is done.',
          );
          if (context.mounted) context.go('/home');
        },
      ),
    ),
  ),
];

/// SC1 → B1 → B2 → B3 → B4 → credit check consent → checking → under review.
List<RouteBase> _borrowRoutes(Session session, BorrowFlow b) => [
  GoRoute(
    path: '/borrow',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 300,
      BorrowAmountScreen(
        flow: b,
        onClose: () => context.pop(),
        onNext: () => context.push('/borrow/purpose'),
        onAboveLimit: () => context.push('/borrow/above-limit'),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/above-limit',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      BorrowStops.aboveLimit(
        max: b.max,
        level: session.level < 1 ? 1 : session.level,
        onUseMax: () {
          b.digits = '${b.max}';
          context.pushReplacement('/borrow/purpose');
        },
        onChange: () => context.pop(),
        onBack: () => context.pop(),
        onHelp: () => _help(context),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/purpose',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      BorrowPurposeScreen(
        flow: b,
        onBack: () => context.pop(),
        onNext: () => context.push('/borrow/period'),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/period',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      BorrowPeriodScreen(
        flow: b,
        onBack: () => context.pop(),
        onNext: () => context.push('/borrow/review'),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/review',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 200,
      BorrowReviewScreen(
        flow: b,
        payoutLabel: _payoutLabel(session.phone),
        onBack: () => context.pop(),
        onAgreement: () => context.push('/legal/draft'),
        onConfirm: () => context.push('/borrow/consent'),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/consent',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 180,
      CheckStatusScreen(
        section: 'Loan request',
        icon: 'ac_doc',
        title: 'Allow a credit check?',
        body: 'LendWise will ask gnuGrid, a credit reference bureau, for a credit score to assess this loan request.',
        note: 'By continuing, you give LendWise permission to request your credit score for this application.',
        primary: 'Agree and send',
        onPrimary: () => context.push('/borrow/checking'),
        secondary: 'Go back',
        onSecondary: () => context.pop(),
        onBack: () => context.pop(),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/checking',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 180,
      _Submitting(
        submit: () async {
          session.requestRef = await b.gateway.submit(
            amount: b.amount,
            days: b.days,
            purpose: b.purpose ?? '',
          );
          session.applications.insert(
            0,
            ApplicationRow(
              b.amount,
              DateTime.now(),
              ApplicationStatus.checking,
              reference: session.requestRef,
            ),
          );
          return session.requestRef!;
        },
        onDone: () => context.pushReplacement('/borrow/under-review'),
        onError: (e) => context.pushReplacement(
          '/borrow/delayed',
          extra: e is ApiException && e.status != null && e.status! < 500 ? e.message : null,
        ),
      ),
    ),
  ),
  GoRoute(
    path: '/borrow/under-review',
    pageBuilder: (context, state) {
      bool left = false;
      void home() {
      if (left) return;
      left = true;
      final q = b.quote;
      session.offer = LoanOffer(
        amount: q.amount,
        interest: q.interest,
        dueDate: q.dueDate,
        payoutLabel: _payoutLabel(session.phone),
        network: _payoutLabel(session.phone).split(' ').first,
        expiresAt: DateTime.now().add(const Duration(days: 1)),
        lateFeePercent: q.lateFeePercent,
      );
      session.notify(
        NoticeKind.received,
        'We received your application',
        'Your UGX ${ugx(q.amount)} request is being checked.',
        route: '/applications',
      );
      session.update(home: HomeStates.requestChecking);
      context.go('/home');
      }

      return _dissolve(
        state,
        ms: 200,
        AutoRedirectStatus(
          delay: const Duration(milliseconds: 2200),
          onRedirect: home,
          child: CheckStatusScreen(
            section: 'Loan request',
            icon: 'ac_clock',
            title: 'Your request is under review',
            body:
                'We’ll notify you when there’s a decision on your UGX ${ugx(b.amount)} request. Taking you back to Home…',
            busy: true,
            primary: 'Back to Home',
            onPrimary: home,
            onBack: home,
          ),
        ),
      );
    },
  ),
  GoRoute(
    path: '/borrow/status',
    pageBuilder: (context, state) {
      final open = session.applications
          .where((a) => a.status == ApplicationStatus.checking)
          .firstOrNull;
      final sent = open == null ? '' : ' you sent on ${DateFormat('d MMM').format(open.sent)}';
      final amount = open == null ? 'loan request' : 'UGX ${ugx(open.amount)} request';
      void back() => context.canPop() ? context.pop() : context.go('/home');
      return _dissolve(
        state,
        ms: 200,
        CheckStatusScreen(
          section: 'Loan request',
          icon: 'ac_clock',
          title: 'Your request is under review',
          body: 'We are checking your $amount$sent. We’ll notify you as soon as there’s a decision.',
          busy: true,
          primary: 'Back to Home',
          onPrimary: back,
          secondary: 'All requests',
          onSecondary: () => context.push('/applications'),
          onBack: back,
        ),
      );
    },
  ),
  GoRoute(
    path: '/borrow/delayed',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 200,
      CheckStatusScreen(
        section: 'Loan request',
        icon: 'ac_alert',
        title: state.extra is String ? 'We couldn’t send your request' : 'The credit check is delayed',
        body: state.extra is String
            ? state.extra as String
            : 'We couldn’t reach the credit bureau. Your request is saved. We’ll let you know when there’s an update.',
        primary: 'Back to Home',
        onPrimary: () => context.go('/home'),
        secondary: 'Get help',
        onSecondary: () => _help(context),
        onBack: () => context.go('/home'),
      ),
    ),
  ),
];

String _payoutLabel(String phone) {
  final n = networkOf(phone);
  final name = switch (n) {
    MobileNetwork.mtn => 'MTN',
    MobileNetwork.airtel => 'Airtel',
    null => 'mobile money',
  };
  return '$name ${displayMsisdn(phone)}';
}

/// "Checking your credit" while the request is sent.
class _Submitting extends StatefulWidget {
  const _Submitting({
    required this.submit,
    required this.onDone,
    required this.onError,
  });

  final Future<Object?> Function() submit;
  final VoidCallback onDone;
  final void Function(Object error) onError;

  @override
  State<_Submitting> createState() => _SubmittingState();
}

class _SubmittingState extends State<_Submitting> {
  @override
  void initState() {
    super.initState();
    () async {
      try {
        await Future.wait([
          widget.submit(),
          Future<void>.delayed(const Duration(milliseconds: 1200)),
        ]);
        if (mounted) widget.onDone();
      } catch (e) {
        if (mounted) widget.onError(e);
      }
    }();
  }

  @override
  Widget build(BuildContext context) => const CheckStatusScreen(
    section: 'Loan request',
    icon: 'ac_clock',
    title: 'Checking your credit',
    body: 'Your request has been submitted. We’re getting the information needed to review it.',
    busy: true,
  );
}

/// O1 → O3 → O4, or O1 → O2.
List<RouteBase> _offerRoutes(Session session, BorrowFlow borrow) => [
  GoRoute(
    path: '/offer',
    redirect: (context, state) => session.offer == null
        ? (session.activeLoan != null || identical(session.home, HomeStates.moneyOnWay)
            ? '/loans'
            : '/home')
        : null,
    pageBuilder: (context, state) {
      final o = session.offer;
      if (o == null) return _dissolve(state, const SizedBox());
      return _dissolve(
        state,
        ms: 220,
        OfferReviewScreen(
          offer: o,
          onBack: () => context.pop(),
          onAgreement: () => context.push('/legal/agreement'),
          onAccept: () async {
            final ok = await showOfferSheet(
              context,
              title: 'Accept this loan?',
              body:
                  'You’ll receive UGX ${ugx(o.amount)} on ${o.network}.\nRepay UGX ${ugx(o.total)} by ${shortDate(o.dueDate)}.',
              confirm: 'Accept and get money',
              cancel: 'Go back',
              offer: o,
            );
            if (!ok || !context.mounted) return;
            try {
              await lwWorking(context, 'Accepting your loan…', () => borrow.gateway.acceptOffer(session.requestRef ?? ''));
            } catch (e) {
              if (e is ApiException && e.status == 409) {
                await _resync(session);
                if (session.offer == null) {
                  if (context.mounted) {
                    await lwFailed(context, 'Offer no longer open', '$e');
                    if (context.mounted) context.go('/home');
                  }
                  return;
                }
              }
              if (context.mounted) await lwFailed(context, 'Could not accept', '$e');
              return;
            }
            final accepted = o;
            if (session.live && activeBackend != null) {
              session.offer = null;
              session.setLatestApplication(ApplicationStatus.received);
              session.update(home: HomeStates.moneyOnWay);
              unawaited(_resync(session));
            }
            if (context.mounted) context.pushReplacement('/offer/accepted', extra: accepted);
          },
          onDecline: () async {
            final ok = await showOfferSheet(
              context,
              title: 'Decline this offer?',
              body: 'You won’t receive any money or owe a repayment.',
              confirm: 'Decline offer',
              cancel: 'Keep offer',
              height: 320,
            );
            if (!ok || !context.mounted) return;
            try {
              await lwWorking(
                context,
                'Declining offer…',
                () => borrow.gateway.declineOffer(session.requestRef ?? ''),
              );
            } catch (e) {
              if (context.mounted) await lwFailed(context, 'Could not decline', '$e');
              return;
            }
            final b = activeBackend;
            if (session.live && b != null) {
              try {
                await syncSession(session, b);
              } catch (_) {}
            } else {
              session.setLatestApplication(ApplicationStatus.expired);
              session.offer = null;
              session.update(home: HomeStates.ready);
            }
            if (context.mounted) context.go('/home');
          },
        ),
      );
    },
  ),
  GoRoute(
    path: '/offer/accepted',
    pageBuilder: (context, state) {
      final o = (state.extra as LoanOffer?) ?? session.offer;
      return _dissolve(
        state,
        ms: 200,
        SuccessScreen(
          title: 'Offer accepted',
          body:
              'We’re sending UGX ${ugx(o?.amount ?? 0)} to your ${o?.network ?? 'mobile money'} number.',
          button: 'Track payout',
          onButton: () async {
            final b = activeBackend;
            if (session.live && b != null) {
              // The real loan, as the API opened it: its money is still on the way.
              await lwWorking(context, 'Checking your payout…', () async {
                try {
                  await syncSession(session, b);
                } catch (_) {}
              });
              session.offer = null;
              if (identical(session.home, HomeStates.offerReady)) {
                session.update(home: HomeStates.moneyOnWay);
              }
              if (context.mounted) context.go('/home');
              return;
            }
            if (o != null) {
              final now = DateTime.now();
              session.loans = [
                Loan(
                  reference:
                      'LN-${now.year}-${(session.loans.length + 1).toString().padLeft(4, '0')}',
                  amount: o.amount,
                  interest: o.interest,
                  repaid: 0,
                  dueDate: o.dueDate,
                  startDate: now,
                  payoutLabel: o.payoutLabel,
                  purpose: 'Business',
                  payments: [
                    LoanMove(
                      incoming: true,
                      amount: o.amount,
                      date: now,
                      detail: o.payoutLabel,
                    ),
                  ],
                ),
                ...session.loans,
              ];
              session.offer = null;
              session.setLatestApplication(ApplicationStatus.received);
            }
            if (o != null) {
              session.notify(
                NoticeKind.moneySent,
                'Money sent',
                'UGX ${ugx(o.amount)} is on its way to ${o.payoutLabel}.',
                route: '/loans',
              );
            }
            session.update(home: HomeStates.moneyOnWay);
            context.go('/home');
          },
        ),
      );
    },
  ),
];

/// L0–L5 → L2 → L3.
List<RouteBase> _loanRoutes(Session session) => [
  GoRoute(
    path: '/loans',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 200,
      ListenableBuilder(
        listenable: session,
        builder: (context, _) => MyLoansScreen(
          loans: session.loans,
          onPay: (l) => _repay(context, session),
          onDetails: (l) => context.push('/loans/detail', extra: l),
        ),
      ),
    ),
  ),
  GoRoute(
    path: '/loans/detail',
    pageBuilder: (context, state) {
      final loan = state.extra as Loan? ?? session.activeLoan;
      if (loan == null) return _dissolve(state, const SizedBox());
      return _dissolve(
        state,
        ms: 220,
        LoanDetailScreen(
          loan: loan,
          onBack: () => context.pop(),
          onAgreement: () => context.push('/legal/agreement', extra: loan),
          onStatement: () => context.push('/loans/activity'),
          onRepay: () => _repay(context, session),
        ),
      );
    },
  ),
  GoRoute(
    path: '/loans/activity',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      MoneyInOutScreen(
        moves: [for (final l in session.loans) ...l.payments],
        onBack: () => context.pop(),
      ),
    ),
  ),
];

/// Set by main to the API gateway when a backend is configured.
RepayGateway repayGateway = DevRepayGateway();

String? _currentPin;

/// Opens the repayment sheet for the active loan and records the payment.
Future<void> _repay(BuildContext context, Session session) async {
  final loan = session.activeLoan;
  if (loan == null) return;
  if (!loan.repayable) {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      const SnackBar(content: Text('Your money is still on the way. You can repay once it lands.')),
    );
    return;
  }
  final paid = await showRepaySheet(
    context,
    leftToRepay: loan.left,
    dueNow: loan.nextDueAmount,
    dueDate: loan.dueDate,
    ownNumber: session.phone,
    gateway: repayGateway,
  );
  if (paid == null) return;
  final levelBefore = session.level < 1 ? 1 : session.level;
  final updated = Loan(
    reference: loan.reference,
    amount: loan.amount,
    interest: loan.interest,
    repaid: loan.repaid + paid,
    dueDate: loan.dueDate,
    startDate: loan.startDate,
    payoutLabel: loan.payoutLabel,
    purpose: loan.purpose,
    overdue: loan.overdue,
    stage: loan.stage,
    closedOnTime: loan.repaid + paid >= loan.total ? !loan.overdue : null,
    payments: [
      LoanMove(
        incoming: false,
        amount: paid,
        date: DateTime.now(),
        detail: _payoutLabel(session.phone),
      ),
      ...loan.payments,
    ],
  );
  session.loans = [
    for (final l in session.loans) identical(l, loan) ? updated : l,
  ];
  final b = activeBackend;
  if (session.live && b != null) {
    // The server's view: the loan, the new level and limit, and its own notifications.
    try {
      await syncSession(session, b);
    } catch (_) {}
  } else {
    session.notify(
      NoticeKind.moneySent,
      updated.paid ? 'Loan repaid' : 'Payment received',
      updated.paid
          ? 'You have repaid ${updated.shortRef} in full. Thank you.'
          : 'UGX ${ugx(paid)} received. UGX ${ugx(updated.left)} left to repay.',
      route: '/loans',
    );
    session.update(home: updated.paid ? HomeStates.ready : session.home);
  }
  if (!context.mounted) return;
  final closed = updated.paid;
  final levelAfter = session.level < 1 ? 1 : session.level;
  final totalLevels = session.levelLimits.isEmpty ? levelAfter : session.levelLimits.length;
  if (closed && levelAfter > levelBefore && b != null) {
    session.pendingLevelUp = null;
    unawaited(b.saveSeenLevel(session.phone, levelAfter));
  }
  await Navigator.of(context).push(
    PageRouteBuilder<void>(
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (ctx, _, _) => PaymentCelebrationScreen(
        paid: paid,
        left: updated.left,
        loanClosed: closed,
        levelBefore: levelBefore,
        levelAfter: levelAfter,
        limitAfter: session.limit,
        totalLevels: totalLevels,
        onDone: () => Navigator.of(ctx).pop(),
      ),
      transitionsBuilder: (_, a, _, child) => FadeTransition(opacity: a, child: child),
    ),
  );
}

Future<void> _logOut(BuildContext context, Session session) async {
  final ok = await showConfirmSheet(
    context,
    icon: 'sheet_logout',
    badge: const Color(0xFF211A25),
    title: 'Log out of LendWise?',
    body: 'You will need your phone number and PIN to sign in again.',
    confirm: 'Log out',
  );
  if (ok && context.mounted) {
    await activeBackend?.signOut();
    session.signOut();
    if (!context.mounted) return;
    context.go('/login');
  }
}

String _paymentSummary(Session s) => _payoutLabel(s.phone);

/// A1 → A2–A6, CL1, AC1–AC7.
List<RouteBase> _accountRoutes(
  Session session,
  AuthGateway authGateway,
  Backend? backend,
) => [
  GoRoute(
    path: '/account',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 200,
      ListenableBuilder(
        listenable: session,
        builder: (context, _) => AccountScreen(
          name: session.fullName,
          avatar: session.avatar,
          phone: displayMsisdn(session.phone),
          idState: _idState(session),
          level: session.level,
          referralCode: session.referralCode,
          paymentSummary: _paymentSummary(session),
          onBack: () => context.go('/home'),
          onLogOut: () => _logOut(context, session),
          onOpen: (key) => switch (key) {
            'help' => _help(context),
            'verify' => context.push('/verify/status'),
            _ => context.push('/account/$key'),
          },
        ),
      ),
    ),
  ),
  GoRoute(
    path: '/account/level',
    pageBuilder: (context, state) {
      return _dissolve(
        state,
        ms: 220,
        ListenableBuilder(
          listenable: session,
          builder: (context, _) {
            final loan = session.repayableLoan;
            final limits = session.levelLimits;
            final level = limits.isEmpty
                ? (session.level < 1 ? 1 : session.level)
                : session.level.clamp(1, limits.length);
            return MyLevelScreen(
              level: level,
              progressToNext: loan == null ? 0 : loan.repaid / loan.total,
              dueLabel: loan == null
                  ? null
                  : shortDate(loan.dueDate).replaceAll(RegExp(r' \d{4}$'), ''),
              initial: session.fullName.isEmpty ? '' : session.fullName[0],
              avatar: session.avatar,
              limits: limits,
              isLoading: session.live && limits.isEmpty,
              onBack: () => context.pop(),
              onRepay: () => _repay(context, session),
              onBorrow: identical(session.home, HomeStates.ready)
                  ? () => context.go('/home')
                  : null,
            );
          },
        ),
      );
    },
  ),
  GoRoute(path: '/account/settings', redirect: (_, _) => '/settings'),
  GoRoute(
    path: '/settings',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      SettingsScreen(
        loadPrefs: () async {
          final b = activeBackend;
          return b == null ? null : AccountApi(b.api).preferences();
        },
        savePrefs: (p) => AccountApi(activeBackend!.api).savePreferences(p),
        version: _appVersion,
        onBack: () => context.pop(),
        onOpen: (key) async {
          switch (key) {
            case 'data':
              if (await _dataRequest(context, 'access') && context.mounted) {
                context.push('/account/data-requested');
              }
            case 'delete':
              final ok = await showConfirmSheet(
                context,
                icon: 'sheet_trash',
                badge: const Color(0xFFE5484D),
                title: 'Delete your account?',
                body: 'We close your account and erase your data, except records the law says we must keep. You need to have no open loan.',
                confirm: 'Delete my account',
              );
              if (ok && context.mounted && await _dataRequest(context, 'deletion') && context.mounted) {
                context.push('/account/deletion-requested');
              }
            case 'privacy' || 'terms':
              context.push('/legal/$key');
          }
        },
      ),
    ),
  ),
  GoRoute(
    path: '/account/payments',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      PaymentMethodsScreen(
        numbers: [
          PaymentNumber(
            displayMsisdn(session.phone),
            'Your number · loans are sent here',
            main: true,
          ),
        ],
        onBack: () => context.pop(),
      ),
    ),
  ),
  GoRoute(
    path: '/account/security',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      SecurityScreen(
        fingerprint: session.fingerprint,
        onFingerprint: (v) => _setFingerprint(context, session, v),
        onChangePin: () => context.push('/account/pin'),
        onScamTips: () => showScamSafetySheet(context),
        onBack: () => context.pop(),
      ),
    ),
  ),
  GoRoute(
    path: '/account/invite',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      InviteScreen(code: session.referralCode, onBack: () => context.pop()),
    ),
  ),
  GoRoute(
    path: '/account/details',
    // Personal details come from onboarding; finish the ID check first.
    redirect: (context, state) {
      final s = _idState(session);
      return s == IdState.notStarted || s == IdState.rejected ? '/verify' : null;
    },
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      ListenableBuilder(
        listenable: session,
        builder: (context, _) => PersonalDetailsScreen(
          fullName: session.fullName,
          dateOfBirth: session.dateOfBirth,
          nin: session.nin,
          phone: displayMsisdn(session.phone),
          email: session.email,
          avatar: session.avatar,
          verified: session.idConfirmed,
          onBack: () => context.pop(),
          onChangePhoto: () => _changePhoto(context, session),
          onCorrect: () => _help(context),
          onEmail: () => _help(context),
        ),
      ),
    ),
  ),
  GoRoute(
    path: '/account/pin',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      PinScreen.enter(
        onBack: () => context.pop(),
        onSubmit: (pin) async {
          final ok = await authGateway.logIn(phone: session.phone, pin: pin);
          if (ok && context.mounted) {
            _currentPin = pin;
            context.pushReplacement('/account/pin/new');
          }
          return ok;
        },
      ),
    ),
  ),
  GoRoute(
    path: '/account/pin/new',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      PinScreen.create(
        onBack: () => context.pop(),
        onSubmit: (pin) async {
          final ok = await authGateway.changePin(_currentPin ?? '', pin);
          _currentPin = null;
          if (ok && context.mounted) context.pushReplacement('/account/pin/done');
          return ok;
        },
      ),
    ),
  ),
  GoRoute(
    path: '/account/pin/done',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      SuccessScreen(
        title: 'PIN changed',
        body: 'Use your new PIN next time you sign in.',
        button: 'Done',
        onButton: () => context.pop(),
      ),
    ),
  ),
  GoRoute(
    path: '/account/data-requested',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      SuccessScreen(
        title: 'We are preparing your data',
        body: 'Our team is preparing a copy of the data we hold about you. We will let you know when it is ready.',
        button: 'Done',
        onButton: () => context.pop(),
      ),
    ),
  ),
  GoRoute(
    path: '/account/deletion-requested',
    pageBuilder: (context, state) => _dissolve(
      state,
      ms: 220,
      SuccessScreen(
        title: 'Request received',
        body: 'Our team will close your account and erase your data. We will let you know when it is done.',
        button: 'Done',
        onButton: () => context.go('/home'),
      ),
    ),
  ),
];

/// N1–N3, S2–S3, LEG1–LEG4.
List<RouteBase> _supportRoutes(Session session, BorrowFlow borrow) => [
      GoRoute(
        path: '/notifications',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          _Notifications(session: session),
        ),
      ),
      GoRoute(
        path: '/help',
        pageBuilder: (context, state) {
          final loan = session.activeLoan;
          return _dissolve(
            state,
            ms: 180,
            SupportAssistantScreen(
              startTopic: state.uri.queryParameters['topic'],
              facts: SupportFacts(
                limit: borrow.max,
                level: session.level,
                leftToRepay: loan != null && loan.repayable ? loan.left : null,
                dueDate: loan != null && loan.repayable ? loan.dueDate : null,
                failedPayoutAmount:
                    loan != null && loan.stage == LoanStage.notSent ? loan.amount : null,
                failedPayoutLabel:
                    loan != null && loan.stage == LoanStage.notSent ? loan.payoutLabel : null,
                failedPayoutRef:
                    loan != null && loan.stage == LoanStage.notSent ? loan.shortRef : null,
              ),
              onBack: () => context.canPop() ? context.pop() : context.go('/home'),
              onTopics: () => context.push('/help/topics'),
              onSeeLevel: () => context.push('/account/level'),
              onRepay: () => _repay(context, session),
              onAsk: (q) => context.push('/ask?q=${Uri.encodeQueryComponent(q)}'),
              userAvatar: session.avatar,
              userName: session.fullName,
              userVerified: session.idConfirmed,
              ask: activeBackend == null ? null : _askAssistant,
              onPerson: () => context.push('/help/chat'),
              onBorrowAgain: () async {
                context.go('/home');
                final ctx = lwNavigatorKey.currentContext;
                if (ctx != null && ctx.mounted) await _startBorrow(ctx, session, borrow);
              },
              onRoute: (r) {
                final safe = safeAppRoute(r);
                if (safe != null) context.push(safe);
              },
            ),
          );
        },
      ),
      GoRoute(
        path: '/help/chat',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          LiveChatScreen(
            chat: activeBackend == null ? _LocalChat() : _TicketChat(SupportApi(activeBackend!.api)),
            onBack: () => context.pop(),
            userAvatar: session.avatar,
            userName: session.fullName,
          ),
        ),
      ),
      GoRoute(
        path: '/help/topics',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 180,
          SupportTopicsScreen(
            onBack: () => context.pop(),
            onTopic: (t) => context.pushReplacement('/help?topic=$t'),
          ),
        ),
      ),
      GoRoute(
        path: '/legal/:doc',
        pageBuilder: (context, state) {
          final loan = state.extra is Loan ? state.extra! as Loan : session.activeLoan;
          final q = borrow.quote;
          final doc = switch (state.pathParameters['doc']) {
            'terms' => LegalDocs.terms,
            'draft' => LegalDocs.draftAgreement(
                borrower: session.fullName,
                phone: displayMsisdn(session.phone),
                amount: q.amount,
                payout: _payoutLabel(session.phone),
                ratePercent: q.monthlyRatePercent,
                interest: q.interest,
                fees: q.fees,
                dueDate: q.dueDate,
              ),
            'agreement' => LegalDocs.agreement(
                borrower: session.fullName,
                phone: displayMsisdn(session.phone),
                amount: loan?.amount ?? q.amount,
                payout: _payoutLabel(session.phone),
                sentOn: loan?.startDate ?? DateTime.now(),
                ratePercent: q.monthlyRatePercent,
                interest: loan?.interest ?? q.interest,
                fees: q.fees,
                dueDate: loan?.dueDate ?? q.dueDate,
              ),
            _ => LegalDocs.privacy,
          };
          return _dissolve(
            state,
            ms: 220,
            LegalScreen(doc: doc, onBack: () => context.pop()),
          );
        },
      ),
    ];

/// Section 20: AI features, access, Ask LendWise, answers and history.
List<RouteBase> _aiRoutes(Session session) => [
      GoRoute(
        path: '/ai',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          AiFeaturesScreen(
            onBack: () => context.pop(),
            onOpen: (k) => context.push(switch (k) {
              'ask' => '/ask',
              'access' => '/ai/access',
              _ => '/ai/history',
            }),
          ),
        ),
      ),
      GoRoute(
        path: '/ai/access',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          AiAccessScreen(
            askEachTime: session.aiAskEachTime,
            onChanged: (v) => session.aiAskEachTime = v,
            onBack: () => context.pop(),
          ),
        ),
      ),
      GoRoute(
        path: '/ai/history',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          AiHistoryScreen(
            chats: session.aiChats,
            onBack: () => context.pop(),
            onOpen: (chat) => context.push('/ask/answer', extra: chat),
          ),
        ),
      ),
      GoRoute(
        path: '/ask',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          AskLendWiseScreen(
            onBack: () => context.canPop() ? context.pop() : context.go('/home'),
            onOpen: (k) async {
              switch (k) {
                case 'schedule':
                  final loan = session.activeLoan;
                  var shared = false;
                  if (session.aiAskEachTime && loan != null) {
                    shared = await showAllowAccessSheet(context);
                  }
                  final chat = AiChat(
                    title: 'Explain my repayment schedule',
                    shared: shared,
                    balance: shared ? loan!.left : null,
                    dueDate: shared ? loan!.dueDate : null,
                  );
                  session.aiChats.insert(0, chat);
                  if (context.mounted) context.push('/ask/answer', extra: chat);
                case 'loans':
                  context.push('/loans');
                case 'topics':
                  context.push('/help/topics');
                case 'features':
                  context.push('/ai');
              }
            },
          ),
        ),
      ),
      GoRoute(
        path: '/ask/answer',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          AiAnswerScreen(
            chat: state.extra! as AiChat,
            onBack: () => context.pop(),
            onMyLoans: () => context.push('/loans'),
          ),
        ),
      ),
    ];

/// Scam tips once, then the borrow flow with fresh limits.
Future<void> _startBorrow(BuildContext context, Session session, BorrowFlow borrow) async {
  if (!session.scamTipsSeen) {
    if (!await showScamSafetySheet(context)) return;
    session.scamTipsSeen = true;
  }
  borrow.reset();
  final (min, max) = await borrow.gateway.limits();
  borrow
    ..min = min
    ..max = max;
  if (context.mounted) context.push('/borrow');
}

/// Moves Home on when a review finishes: ID check, loan decision, payout.
void watchDecisions(Session session, VerifyFlow verify, BorrowFlow borrow) {
  HomeView? waitingOn;
  session.addListener(() async {
    final home = session.home;
    if (identical(home, waitingOn)) return;
    waitingOn = home;
    if (identical(home, HomeStates.idChecking)) {
      final ok = await verify.gateway.identityDecision();
      if (!identical(session.home, HomeStates.idChecking) || !ok) return;
      session.idConfirmed = true;
      session.identityStatus = 'verified';
      if (session.limit <= 0 && session.levelLimits.isNotEmpty) {
        final idx = (session.level - 1).clamp(0, session.levelLimits.length - 1);
        session.limit = session.levelLimits[idx];
      }
      session.notify(
        NoticeKind.identity,
        'Your identity is confirmed',
        'You can now ask for a loan.',
        route: '/home',
      );
      session.update(home: HomeStates.ready);
      await _resync(session);
    } else if (identical(home, HomeStates.requestChecking)) {
      final decision = await borrow.gateway.decision(session.requestRef ?? '');
      if (!identical(session.home, HomeStates.requestChecking)) return;
      if (decision.approved) {
        session.setLatestApplication(ApplicationStatus.offerReady);
        session.notify(
          NoticeKind.offer,
          'Your loan offer is ready',
          'Review and accept it before it expires.',
          route: '/offer',
        );
        session.update(home: HomeStates.offerReady);
        await _resync(session);
      } else {
        session.setLatestApplication(ApplicationStatus.notApproved, reason: decision.reason);
        session.notify(
          NoticeKind.received,
          'Not approved this time',
          decision.reason ?? 'Tap to see why.',
          route: '/applications',
        );
        session.offer = null;
        session.update(home: HomeStates.ready);
        await _resync(session);
      }
    } else if (identical(home, HomeStates.moneyOnWay)) {
      final ref = session.requestRef ?? session.activeLoan?.reference ?? '';
      final ok = await borrow.gateway.payoutDelivered(ref);
      if (!identical(session.home, HomeStates.moneyOnWay)) return;
      session.update(home: ok ? HomeStates.loanActive : HomeStates.notSent);
      await _resync(session);
    }
  });
}

/// AP1 → O1, BS4, BS5.
List<RouteBase> _applicationRoutes(Session session, BorrowFlow borrow) => [
      GoRoute(
        path: '/applications',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          ApplicationsScreen(
            rows: session.applications,
            onBack: () => context.canPop() ? context.pop() : context.go('/home'),
            onOpen: (row) {
              switch (row.status) {
                case ApplicationStatus.offerReady:
                  if (session.offer != null) context.push('/offer');
                case ApplicationStatus.expired:
                  context.push('/applications/expired');
                case ApplicationStatus.notApproved:
                  context.push('/applications/declined', extra: row);
                case ApplicationStatus.received:
                  context.push('/loans');
                case ApplicationStatus.checking:
                  context.push('/borrow/status');
              }
            },
          ),
        ),
      ),
      GoRoute(
        path: '/applications/expired',
        pageBuilder: (context, state) => _dissolve(
          state,
          ms: 220,
          BorrowStops.expired(
            onNewLoan: () async {
              context.go('/home');
              final ctx = lwNavigatorKey.currentContext;
              if (ctx != null && ctx.mounted) await _startBorrow(ctx, session, borrow);
            },
            onHome: () => context.go('/home'),
            onBack: () => context.pop(),
            onHelp: () => _help(context),
          ),
        ),
      ),
      GoRoute(
        path: '/applications/declined',
        pageBuilder: (context, state) {
          final row = state.extra! as ApplicationRow;
          return _dissolve(
            state,
            ms: 220,
            BorrowStops.declined(
              reason: row.reason ?? 'We could not approve this request.',
              requested: 'UGX ${ugx(row.amount)}',
              decided: shortDate(row.decided ?? row.sent),
              onHome: () => context.go('/home'),
              onTalk: () => _help(context),
              onBack: () => context.pop(),
              onHelp: () => _help(context),
            ),
          );
        },
      ),
    ];

/// Backwards-compatible redirects and parameterized deep links.
/// Registered after static routes so `/loans/detail`, `/loans/activity`,
/// `/applications/expired`, and `/applications/declined` match first.
List<RouteBase> _legacyRedirectRoutes() => [
      GoRoute(path: '/loans/:id', redirect: (_, _) => '/loans'),
      GoRoute(path: '/applications/:id', redirect: (_, _) => '/applications'),
      GoRoute(path: '/dashboard/credit', redirect: (_, _) => '/home'),
      GoRoute(path: '/dashboard/home', redirect: (_, _) => '/home'),
      GoRoute(path: '/kyc/documents', redirect: (_, _) => '/verify'),
      GoRoute(path: '/credit/level', redirect: (_, _) => '/account/level'),
      GoRoute(path: '/invite', redirect: (_, _) => '/account/invite'),
      GoRoute(path: '/support/tickets/:id', redirect: (_, _) => '/help/chat'),
      GoRoute(path: '/support/history', redirect: (_, _) => '/help/chat'),
      GoRoute(path: '/profile/settings', redirect: (_, _) => '/settings'),
      GoRoute(path: '/profile/payment-methods', redirect: (_, _) => '/account/payments'),
      GoRoute(path: '/loan/choose-amount', redirect: (_, _) => '/borrow'),
    ];

/// Sends the SMS code, then opens the code screen; shows why when it cannot.
Future<void> _sendCode(BuildContext context, AuthFlow flow) async {
  try {
    await flow.gateway.sendCode(flow.phone);
    if (context.mounted) context.push('/signup/code');
  } catch (e) {
    if (!context.mounted) return;
    lwToast(context, '$e', success: false);
  }
}

/// Reloads the session from the API, when one is connected.
Future<void> _resync(Session session) async {
  final b = activeBackend;
  if (b == null) return;
  try {
    await syncSession(session, b);
  } catch (_) {}
}

/// Shows Android's location permission pop-up; opens app settings when the
/// borrower refused it for good earlier.
Future<void> _askLocation() async {
  try {
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    if (p == LocationPermission.deniedForever) await Geolocator.openAppSettings();
  } catch (_) {
    // No location service on this phone; the app works without it.
  }
}

/// The ID check state shown on the account header.
IdState _idState(Session session) {
  if (session.idConfirmed) return IdState.confirmed;
  if (session.identityStatus == 'rejected') return IdState.rejected;
  if (session.identityStatus == 'pending' || identical(session.home, HomeStates.idChecking)) {
    return IdState.pending;
  }
  if (!identical(session.home, HomeStates.verifyId) &&
      session.identityStatus == 'not_started' &&
      activeBackend == null) {
    // Test-data builds move past the ID check without an API status.
    return IdState.confirmed;
  }
  return IdState.notStarted;
}

/// Turns fingerprint unlock on (after the phone confirms the finger) or off.
/// Completes with the setting now in force.
Future<bool> _setFingerprint(BuildContext context, Session session, bool on) async {
  if (on) {
    if (!await biometricAvailable()) {
      if (context.mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(
          content: Text('Add a fingerprint in your phone settings first, then try again.'),
        ));
      }
      return false;
    }
    if (!await confirmBiometric('Confirm your fingerprint to turn on unlock')) return false;
  }
  session.fingerprint = on;
  await activeBackend?.setFingerprintOn(on);
  session.update();
  return on;
}

String? _assistantConversation;

/// Sends a typed question to the backend support assistant.
Future<AssistantAnswer> _askAssistant(String text) async {
  final reply = await AssistantApi(activeBackend!.api).send(
    conversationId: _assistantConversation,
    text: text,
  );
  _assistantConversation = reply.conversationId;
  return AssistantAnswer(reply.message.text, [
    for (final a in reply.message.actions) (kind: a.kind, label: a.label, value: a.value),
  ]);
}

/// The live chat kept as a support ticket on the API.
class _TicketChat implements LiveChat {
  _TicketChat(this.api);

  final SupportApi api;
  String? _id;

  @override
  Future<(String?, List<ChatLine>)> load() async {
    final t = _id == null ? await api.openTicket() : await api.ticket(_id!);
    if (t == null) return (null, <ChatLine>[]);
    _id = t.id;
    return (
      t.reference,
      [
        for (final m in t.messages)
          ChatLine(
            mine: m.mine,
            text: m.body,
            at: m.at,
            from: m.mine ? null : (m.author == 'system' ? 'LendWise' : m.authorName ?? 'LendWise support'),
            staff: m.author == 'staff',
          ),
      ],
    );
  }

  @override
  Future<void> send(String text) async {
    if (_id == null) {
      _id = (await api.start(text)).id;
    } else {
      await api.send(_id!, text);
    }
  }
}

/// Test-data builds: keeps the chat on the phone only.
class _LocalChat implements LiveChat {
  static final _lines = <ChatLine>[];

  @override
  Future<(String?, List<ChatLine>)> load() async => (null, List.of(_lines));

  @override
  Future<void> send(String text) async {
    final first = _lines.isEmpty;
    _lines.add(ChatLine(mine: true, text: text, at: DateTime.now()));
    if (first) {
      _lines.add(ChatLine(
        mine: false,
        from: 'LendWise',
        text: 'Thanks, we have your request. Our team usually replies within a few hours.',
        at: DateTime.now(),
      ));
    }
  }
}

/// Reads ID card photos on the phone.
final _idReader = IdReader();

/// Remembers how far onboarding got (see [OnboardingProgress]).
final onboardingProgress = OnboardingProgress();
Session? _trackedSession;
VerifyFlow? _trackedVerify;

/// Saves onboarding progress whenever the borrower moves between screens.
void trackOnboarding(GoRouter router, Session session, VerifyFlow verify) {
  _trackedSession = session;
  _trackedVerify = verify;
  router.routerDelegate.addListener(() {
    final path = router.routerDelegate.currentConfiguration.uri.path;
    onboardingProgress.reached(path);
    saveOnboarding();
  });
}

/// Writes the current onboarding answers to the phone (also when the app goes to the background).
Future<void> saveOnboarding() async {
  final s = _trackedSession, v = _trackedVerify;
  if (s == null || v == null || s.phone.isEmpty) return;
  await onboardingProgress.save(owner: s.phone, v: v, answers: _aboutAnswers, contact: _familyContact);
}

/// Opens the screen where onboarding stopped, or the start when there is none.
Future<void> _resumeOnboarding(
  BuildContext context,
  Session session,
  VerifyFlow v, {
  bool fromStart = false,
}) async {
  if (onboardingProgress.owner != session.phone) onboardingProgress.step = null;
  final step = onboardingProgress.step ??
      await onboardingProgress.restore(
        owner: session.phone,
        v: v,
        answers: _aboutAnswers,
        contact: _familyContact,
      );
  if (!context.mounted) return;
  if (step != null && step != '/verify/consent') {
    context.push(step);
  } else {
    context.push(fromStart ? '/verify/consent' : '/verify');
  }
}

/// Picks a new profile photo (camera or gallery) and uploads it.
Future<void> _changePhoto(BuildContext context, Session session) async {
  final source = await showLwSheet<ImageSource>(
    context,
    (ctx) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: const Text('Take a photo'),
            onTap: () => Navigator.pop(ctx, ImageSource.camera),
          ),
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: const Text('Choose from gallery'),
            onTap: () => Navigator.pop(ctx, ImageSource.gallery),
          ),
        ],
      ),
    ),
  );
  if (source == null) return;
  final file = await ImagePicker().pickImage(
    source: source,
    preferredCameraDevice: CameraDevice.front,
    maxWidth: 1024,
    imageQuality: 88,
  );
  if (file == null) return;
  final b = activeBackend;
  if (b == null) {
    session.avatar = FileImage(File(file.path));
    session.update();
    return;
  }
  if (!context.mounted) return;
  try {
    await lwWorking(context, 'Saving your photo…', () async {
      await b.uploadAvatar(file.path);
      await syncSession(session, b);
    });
    if (context.mounted) lwToast(context, 'Profile photo updated');
  } catch (e) {
    if (context.mounted) lwToast(context, '$e', success: false);
  }
}


/// N1 with the server's read state, and a prompt when phone notifications are off.
class _Notifications extends StatefulWidget {
  const _Notifications({required this.session});

  final Session session;

  @override
  State<_Notifications> createState() => _NotificationsState();
}

class _NotificationsState extends State<_Notifications> with WidgetsBindingObserver {
  static const _settings = MethodChannel('lendwise/settings');
  bool _pushOff = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _check();
    final b = activeBackend;
    if (b != null) syncNotices(widget.session, b).then((_) => mounted ? setState(() {}) : null);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  Future<void> _check() async {
    final b = activeBackend;
    if (b == null) return;
    final on = await b.push.permitted;
    if (mounted) setState(() => _pushOff = !on);
    if (on) await b.registerDevice();
  }

  Future<void> _turnOn() async {
    final b = activeBackend;
    if (b == null) return;
    if (await b.push.requestPermission()) {
      await b.registerDevice();
      await _check();
      return;
    }
    // Android stops asking after two refusals; open LendWise's notification settings instead.
    try {
      await _settings.invokeMethod<void>('openNotificationSettings');
    } catch (_) {}
  }

  Future<void> _read(Notice n) async {
    final b = activeBackend;
    if (b == null || n.id == null) return;
    try {
      await b.api.request('POST', '/v1/me/notifications/${n.id}/read');
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    return NotificationsScreen(
      notices: session.notices,
      pushOff: _pushOff,
      onTurnOn: _turnOn,
      onBack: () {
        session.noticesChanged();
        context.canPop() ? context.pop() : context.go('/home');
      },
      onSettings: () => context.push('/settings'),
      onMarkAll: () {
        session.noticesChanged();
        final b = activeBackend;
        if (b != null) b.api.request('POST', '/v1/me/notifications/read-all').catchError((_) => null);
      },
      onOpen: (n) {
        session.noticesChanged();
        _read(n);
        if (n.route != null) context.push(n.route!);
      },
    );
  }
}

/// Listens to [session] on `/home` and shows the level-up celebration popup
/// once a pending level-up event is available and Home is the active route.
class _HomeRouteHost extends StatefulWidget {
  const _HomeRouteHost({
    required this.session,
    required this.builder,
    this.backend,
  });

  final Session session;
  final Backend? backend;
  final WidgetBuilder builder;

  @override
  State<_HomeRouteHost> createState() => _HomeRouteHostState();
}

class _HomeRouteHostState extends State<_HomeRouteHost> {
  bool _showingPopup = false;

  @override
  void initState() {
    super.initState();
    widget.session.addListener(_onSession);
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeShowLevelUp());
  }

  @override
  void didUpdateWidget(covariant _HomeRouteHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.session != widget.session) {
      oldWidget.session.removeListener(_onSession);
      widget.session.addListener(_onSession);
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeShowLevelUp());
  }

  @override
  void dispose() {
    widget.session.removeListener(_onSession);
    super.dispose();
  }

  void _onSession() {
    if (!mounted) return;
    setState(() {});
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeShowLevelUp());
  }

  Future<void> _maybeShowLevelUp() async {
    if (!mounted || _showingPopup) return;
    final route = ModalRoute.of(context);
    if (route != null && !route.isCurrent) return;
    final event = widget.session.takePendingLevelUp();
    if (event == null) return;
    _showingPopup = true;
    final store = widget.backend ?? activeBackend;
    if (store != null) {
      unawaited(store.saveSeenLevel(widget.session.phone, event.levelAfter));
    }
    try {
      await showLevelUpPopup(
        context,
        levelBefore: event.levelBefore,
        levelAfter: event.levelAfter,
        limitAfter: event.limitAfter,
        totalLevels: event.totalLevels,
        onSeeLevel: () {
          if (mounted) context.push('/account/level');
        },
      );
    } finally {
      _showingPopup = false;
    }
  }

  @override
  Widget build(BuildContext context) => widget.builder(context);
}

/// Shows a confirmation screen briefly, then calls [onRedirect] automatically once.
class AutoRedirectStatus extends StatefulWidget {
  const AutoRedirectStatus({
    super.key,
    required this.delay,
    required this.onRedirect,
    required this.child,
  });

  final Duration delay;
  final VoidCallback onRedirect;
  final Widget child;

  @override
  State<AutoRedirectStatus> createState() => _AutoRedirectStatusState();
}

class _AutoRedirectStatusState extends State<AutoRedirectStatus> {
  Timer? _timer;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(widget.delay, () {
      if (!mounted || _done) return;
      _done = true;
      widget.onRedirect();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
