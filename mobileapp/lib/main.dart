import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';
import 'providers/app_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
    ),
  );

  final appState = AppState();
  runApp(CoolCreditApp(appState: appState));
}

class CoolCreditApp extends StatefulWidget {
  final AppState appState;

  const CoolCreditApp({super.key, required this.appState});

  @override
  State<CoolCreditApp> createState() => _CoolCreditAppState();
}

class _CoolCreditAppState extends State<CoolCreditApp> {
  late final _router = AppRouter.createRouter(widget.appState);

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'LendWise',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.system,
      routerConfig: _router,
    );
  }
}
