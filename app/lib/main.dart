import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'data/push_messaging.dart';
import 'providers/app_state.dart';
import 'router.dart';
import 'ui/design/theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
  );
  runApp(LendWiseApp(appState: AppState(push: defaultPushMessaging())));
}

class LendWiseApp extends StatefulWidget {
  final AppState appState;
  const LendWiseApp({super.key, required this.appState});

  @override
  State<LendWiseApp> createState() => _LendWiseAppState();
}

class _LendWiseAppState extends State<LendWiseApp> with WidgetsBindingObserver {
  late final _router = createRouter(widget.appState);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final state = widget.appState;
    state.push.start(
      open: (route) => state.openRoute(route, _router.push),
      received: state.notifications.refresh,
      tokenChanged: state.registerDevice,
    );
  }

  /// Back from the background after a while, the fingerprint is asked again.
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
  Widget build(BuildContext context) => MaterialApp.router(
    title: 'LendWise',
    debugShowCheckedModeBanner: false,
    theme: lendwiseTheme(),
    routerConfig: _router,
  );
}
