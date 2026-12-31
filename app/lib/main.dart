import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api/sync.dart' show syncNotices;
import 'api/backend.dart';
import 'api/borrow_api.dart';
import 'api/push_messaging.dart';
import 'api/verify_api.dart';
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
  if (backendConfigured) {
    final backend = Backend();
    activeBackend = backend;
    runApp(LendWiseApp(flow: AuthFlow(ApiAuthGateway(backend)), backend: backend));
  } else {
    runApp(LendWiseApp(flow: AuthFlow(DevAuthGateway())));
  }
}

class LendWiseApp extends StatefulWidget {
  const LendWiseApp({super.key, required this.flow, this.backend});

  final AuthFlow flow;

  /// The API connection; null runs the app on its own with test data.
  final Backend? backend;

  @override
  State<LendWiseApp> createState() => _LendWiseAppState();
}

class _LendWiseAppState extends State<LendWiseApp> {
  final _session = Session();
  late final _verify = VerifyFlow(
    widget.backend == null ? DevVerifyGateway() : ApiVerifyGateway(widget.backend!),
  );
  late final _borrow = BorrowFlow(
    widget.backend == null ? DevBorrowGateway() : ApiBorrowGateway(widget.backend!),
  );
  AppLifecycleListener? _lifecycle;

  @override
  void dispose() {
    _lifecycle?.dispose();
    super.dispose();
  }

  late final _router = createRouter(
    widget.flow,
    _session,
    _verify,
    _borrow,
    backend: widget.backend,
    restored: widget.backend?.loadSavedSession(),
  );

  @override
  void initState() {
    super.initState();
    final backend = widget.backend;
    if (backend != null) {
      repayGateway = ApiRepayGateway(backend, () => _session.activeLoan?.reference);
      backend.push = defaultPushMessaging();
      backend.push.start(
        open: (route) => _router.push(route),
        received: () => syncNotices(_session, backend),
        tokenChanged: backend.registerDevice,
      );
    }
    watchDecisions(_session, _verify, _borrow);
    trackOnboarding(_router, _session, _verify);
    _lifecycle = AppLifecycleListener(
      onPause: saveOnboarding,
      onHide: saveOnboarding,
      onResume: () {
        final b = widget.backend;
        if (b != null && b.signedIn) syncNotices(_session, b);
      },
    );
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
    // Big phone font settings stay readable without breaking layouts: cap the scale at 1.15.
    builder: (context, child) => MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.15,
      child: child ?? const SizedBox.shrink(),
    ),
  );
}
