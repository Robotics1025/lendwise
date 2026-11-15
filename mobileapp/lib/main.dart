import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';
import 'data/push_messaging.dart';
import 'providers/app_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
    ),
  );

  final appState = AppState(push: defaultPushMessaging());
  runApp(CoolCreditApp(appState: appState));
}

class CoolCreditApp extends StatefulWidget {
  final AppState appState;

  const CoolCreditApp({super.key, required this.appState});

  @override
  State<CoolCreditApp> createState() => _CoolCreditAppState();
}

class _CoolCreditAppState extends State<CoolCreditApp>
    with WidgetsBindingObserver {
  late final _router = AppRouter.createRouter(widget.appState);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final state = widget.appState;
    state.push.start(
      // Locked or not yet restored: the route waits until the borrower is let in.
      open: (route) => state.openRoute(route, _router.push),
      received: state.notifications.refresh,
      tokenChanged: state.registerDevice,
    );
  }

  /// Back from the background after [AppState.relockAfter], biometric login asks again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState lifecycle) {
    final state = widget.appState;
    switch (lifecycle) {
      case AppLifecycleState.hidden || AppLifecycleState.paused:
        state.appPaused(state.clock());
      case AppLifecycleState.resumed:
        state.appResumed(state.clock());
      default:
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'LendWise',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.system,
      routerConfig: _router,
      // Dark clock and battery icons on light screens, light ones in dark mode. Screens with a
      // dark header (Credit, Invite) set their own style on top of this.
      builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: Theme.of(context).brightness == Brightness.dark
            ? SystemUiOverlayStyle.light.copyWith(
                statusBarColor: Colors.transparent,
              )
            : SystemUiOverlayStyle.dark.copyWith(
                statusBarColor: Colors.transparent,
              ),
        child: child!,
      ),
    );
  }
}
