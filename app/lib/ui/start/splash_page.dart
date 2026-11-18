import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../providers/app_state.dart';
import '../design/brand.dart';
import '../design/components.dart';
import '../design/tokens.dart';

/// Figma SP1 to SP3: the mark pops in over a soft green glow, then the name rises.
/// Meanwhile the saved session is restored; then the app opens Home or sign-in.
class SplashPage extends StatefulWidget {
  final AppState appState;
  const SplashPage({super.key, required this.appState});

  @override
  State<SplashPage> createState() => _SplashPageState();
}

class _SplashPageState extends State<SplashPage>
    with SingleTickerProviderStateMixin {
  late final _motion = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1400),
  )..forward();
  late final _restoring = widget.appState.restoreSession();
  String? _error;
  bool _locked = false;

  Animation<double> _phase(
    double from,
    double to, [
    Curve curve = Curves.easeOut,
  ]) => CurvedAnimation(
    parent: _motion,
    curve: Interval(from, to, curve: curve),
  );
  late final _glow = _phase(0.05, 0.6);
  late final _mark = _phase(0.05, 0.55, Curves.elasticOut);
  late final _name = _phase(0.4, 0.75, Curves.easeOutCubic);

  @override
  void initState() {
    super.initState();
    unawaited(_start());
  }

  @override
  void dispose() {
    _motion.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    setState(() {
      _error = null;
      _locked = false;
    });
    try {
      await Future.wait([
        _restoring,
        Future<void>.delayed(const Duration(milliseconds: 1500)),
      ]);
      if (!mounted) return;
      final state = widget.appState;
      final router = GoRouter.of(context);
      if (state.signedIn && !state.unlocked) {
        if (!await state.confirmIdentity('Open LendWise')) {
          if (mounted) {
            setState(() {
              _error = "We couldn't confirm it's you.";
              _locked = true;
            });
          }
          return;
        }
        state.unlock();
      }
      if (!state.signedIn) {
        router.go('/auth/phone');
        return;
      }
      router.go('/home');
      final pending = state.takePendingRoute();
      if (pending != null) unawaited(router.push(pending));
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    }
  }

  Future<void> _usePhone() async {
    try {
      await widget.appState.signOut();
    } catch (_) {}
    if (mounted) context.go('/auth/phone');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Colors.white,
    body: SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Spacer(),
          SizedBox(
            height: 200,
            child: Stack(
              alignment: Alignment.center,
              children: [
                FadeTransition(
                  opacity: _glow,
                  child: ScaleTransition(
                    scale: Tween(begin: 0.6, end: 1.0).animate(_glow),
                    child: Container(
                      width: 260,
                      height: 260,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: RadialGradient(
                          colors: [
                            Lw.greenLight.withValues(alpha: 0.22),
                            Lw.greenLight.withValues(alpha: 0),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                ScaleTransition(
                  scale: Tween(begin: 0.5, end: 1.0).animate(_mark),
                  child: FadeTransition(
                    opacity: _glow,
                    child: const LwMark(height: 90),
                  ),
                ),
              ],
            ),
          ),
          FadeTransition(
            opacity: _name,
            child: SlideTransition(
              position: Tween(
                begin: const Offset(0, 0.4),
                end: Offset.zero,
              ).animate(_name),
              child: Text(
                'LendWise',
                textAlign: TextAlign.center,
                style: lwText(30, weight: FontWeight.w700, color: Lw.navy),
              ),
            ),
          ),
          const Spacer(),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
              child: Column(
                children: [
                  Text(
                    _error!,
                    textAlign: TextAlign.center,
                    style: lwText(15, color: Lw.danger),
                  ),
                  const SizedBox(height: 14),
                  LwButton(_locked ? 'Try again' : 'Retry', onPressed: _start),
                  if (_locked) ...[
                    const SizedBox(height: 10),
                    LwButton(
                      'Sign in with phone and PIN',
                      kind: LwButtonKind.secondary,
                      onPressed: _usePhone,
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    ),
  );
}
