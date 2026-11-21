import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'design/lw_theme.dart';
import 'flow/auth_flow.dart';
import 'flow/borrow_flow.dart';
import 'flow/push.dart';
import 'flow/session.dart';
import 'flow/verify_flow.dart';
import 'router.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
    ),
  );
  runApp(LendWiseApp(flow: AuthFlow(DevAuthGateway())));
}

class LendWiseApp extends StatefulWidget {
  const LendWiseApp({super.key, required this.flow});

  final AuthFlow flow;

  @override
  State<LendWiseApp> createState() => _LendWiseAppState();
}

class _LendWiseAppState extends State<LendWiseApp> {
  final _session = Session();
  final _verify = VerifyFlow(DevVerifyGateway());
  final _borrow = BorrowFlow(DevBorrowGateway());
  late final _router = createRouter(widget.flow, _session, _verify, _borrow);

  @override
  void initState() {
    super.initState();
    watchDecisions(_session, _verify, _borrow);
    final push = LocalPush();
    _session.push = push;
    push.init((route) => _router.push(route));
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
    title: 'LendWise',
    debugShowCheckedModeBanner: false,
    theme: lwTheme(Brightness.light),
    darkTheme: lwTheme(Brightness.dark),
    themeMode: ThemeMode.system,
    routerConfig: _router,
  );
}
