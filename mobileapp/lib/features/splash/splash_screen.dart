import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

class SplashScreen extends StatefulWidget {
  final AppState appState;
  const SplashScreen({super.key, required this.appState});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  );
  late Future<void> _restoring = widget.appState.restoreSession();
  String? _error;

  Animation<double> _phase(
    double from,
    double to, [
    Curve curve = Curves.easeInOut,
  ]) => CurvedAnimation(
    parent: _controller,
    curve: Interval(from, to, curve: curve),
  );

  late final _trace = _phase(0, 0.42, Curves.easeInOutCubic);
  late final _fill = _phase(0.32, 0.55, Curves.easeOut);
  late final _pop = _phase(0.32, 0.62, Curves.easeOutBack);
  late final _shine = _phase(0.55, 0.82, Curves.easeInOut);
  late final _word = _phase(0.55, 0.85, Curves.easeOutCubic);
  late final _tagline = _phase(0.72, 1, Curves.easeOut);

  bool _locked = false;

  Future<void> _start() async {
    setState(() {
      _error = null;
      _locked = false;
    });
    try {
      await _restoring;
      if (!mounted) return;
      final state = widget.appState;
      if (state.signedIn && !state.unlocked) {
        if (!await state.confirmIdentity('Open LendWise')) {
          if (mounted) {
            setState(() {
              _error = "We couldn't confirm it's you. Try again.";
              _locked = true;
            });
          }
          return;
        }
        state.unlock();
      }
      // Someone who has signed in on this phone before skips the intro slides.
      final returning = !state.signedIn && await state.welcomeSeen;
      if (!mounted) return;
      final router = GoRouter.of(context);
      if (!state.signedIn) {
        router.go(returning ? '/auth/login' : '/auth/start');
        return;
      }
      router.go('/dashboard/home');
      // A notification tap or link that arrived while locked opens now, over Home.
      final pending = state.takePendingRoute();
      if (pending != null) unawaited(router.push(pending));
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  /// Fingerprint failed or was cancelled: sign in again with the phone number and PIN instead.
  Future<void> _usePhone() async {
    try {
      await widget.appState.signOut();
    } catch (_) {}
    if (mounted) context.go('/auth/login');
  }

  void _retry() {
    _restoring = widget.appState.restoreSession()..ignore();
    _start();
  }

  @override
  void initState() {
    super.initState();
    _restoring.ignore();
    _controller.forward().whenComplete(() {
      if (mounted) _start();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context) && _controller.isAnimating) {
      _controller.value = 1;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    final color = markColorOf(context);
    return Scaffold(
      backgroundColor: lw.surface,
      body: SafeArea(
        child: Center(
          child: AnimatedBuilder(
            animation: _controller,
            builder: (context, _) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Semantics(
                  label: 'LendWise',
                  child: Transform.scale(
                    scale: 0.9 + 0.1 * _pop.value,
                    child: CustomPaint(
                      size: const Size(117, 120),
                      painter: MarkPainter(
                        color: color,
                        trace: _trace.value,
                        fill: _fill.value,
                        shine: _shine.value == 0 || _shine.value == 1
                            ? -1
                            : _shine.value,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 22),
                Opacity(
                  opacity: _word.value,
                  child: Transform.translate(
                    offset: Offset(0, 16 * (1 - _word.value)),
                    child: const LendwiseWordmark(fontSize: 34),
                  ),
                ),
                const SizedBox(height: 8),
                Opacity(
                  opacity: _tagline.value,
                  child: Text(
                    'Quick loans, made simple',
                    style: TextStyle(color: lw.textMuted, fontSize: 15),
                  ),
                ),
                const SizedBox(height: 36),
                SizedBox(
                  height: 140,
                  child: _error != null
                      ? Column(
                          children: [
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 24,
                              ),
                              child: Text(_error!, textAlign: TextAlign.center),
                            ),
                            TextButton(
                              onPressed: _retry,
                              child: const Text('Retry'),
                            ),
                            if (_locked)
                              TextButton(
                                onPressed: _usePhone,
                                child: const Text(
                                  'Sign in with your phone number instead',
                                ),
                              ),
                          ],
                        )
                      : _controller.isCompleted
                      ? const Align(
                          alignment: Alignment.topCenter,
                          child: SizedBox.square(
                            dimension: 24,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              semanticsLabel: 'Opening LendWise',
                            ),
                          ),
                        )
                      : null,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
