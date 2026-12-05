import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// Shown after the borrower confirms. Checks the application every few seconds and opens the
/// offer as soon as staff approve it; the borrower can leave and will be notified instead.
class ApplicationProcessingScreen extends StatefulWidget {
  final AppState appState;
  final String applicationId;
  final Duration interval;
  const ApplicationProcessingScreen({
    super.key,
    required this.appState,
    required this.applicationId,
    this.interval = const Duration(seconds: 5),
  });

  @override
  State<ApplicationProcessingScreen> createState() =>
      _ApplicationProcessingScreenState();
}

class _ApplicationProcessingScreenState
    extends State<ApplicationProcessingScreen> {
  Timer? _timer;
  bool _rejected = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(widget.interval, (_) => _check());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    try {
      final application = await widget.appState.api.request(
        'GET',
        '/v1/loan-applications/${widget.applicationId}',
      );
      final status = (application as Map)['status'];
      if (!mounted) return;
      if (status == 'approved') {
        _timer?.cancel();
        unawaited(widget.appState.refreshDashboard());
        context.go('/applications/${widget.applicationId}');
      } else if (status == 'rejected') {
        _timer?.cancel();
        setState(() => _rejected = true);
      }
    } catch (_) {
      // Keep waiting; the next check tries again.
    }
  }

  @override
  Widget build(BuildContext context) {
    final lw = context.lw;
    return Scaffold(
      backgroundColor: lw.surface,
      appBar: AppBar(
        backgroundColor: lw.surface,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        leading: IconButton(
          tooltip: 'Close',
          icon: Icon(LucideIcons400.x, color: lw.text),
          onPressed: () => context.go('/dashboard/home'),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(28, 12, 28, 28),
          child: Column(
            children: [
              Text(
                _rejected ? 'Not approved this time' : 'Only one step away…',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: lw.text,
                  fontSize: 28,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                _rejected
                    ? 'We could not approve this application. You can see the '
                          'reason in My applications.'
                    : 'Your loan application has been sent and is now being '
                          'reviewed. Your offer opens here as soon as it is ready, '
                          'and we will also notify you.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: lw.textMuted,
                  fontSize: 17,
                  height: 1.4,
                ),
              ),
              const Spacer(),
              if (!_rejected) ...[
                const LendwiseMark(size: 72),
                const SizedBox(height: 28),
                const SizedBox.square(
                  dimension: 30,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    semanticsLabel: 'Reviewing your application',
                  ),
                ),
              ],
              const Spacer(),
              PrimaryButton(
                label: _rejected ? 'VIEW APPLICATIONS' : 'GO TO HOME',
                onPressed: () => context.go(
                  _rejected
                      ? '/dashboard/menu/applications'
                      : '/dashboard/home',
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
