import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';

class SettingsScreen extends StatefulWidget {
  final AppState appState;
  const SettingsScreen({super.key, required this.appState});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _toggle() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.appState.setMarketing(!widget.appState.marketingSubscribed);
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = widget.appState.marketingSubscribed;
    return SettingsPage(
      title: 'Account settings',
      children: [
        SettingsSection(
          title: 'Marketing messages',
          body:
              'Receive marketing updates and promotional offers from LendWise.',
          active: active,
          activeLabel: 'Active',
          inactiveLabel: 'Off',
          action: active ? 'Unsubscribe' : 'Subscribe',
          busy: _busy,
          onPressed: _toggle,
        ),
        ErrorLine(_error),
      ],
    );
  }
}

/// A page with a back arrow and a large left-aligned title.
class SettingsPage extends StatelessWidget {
  final String title;
  final List<Widget> children;
  const SettingsPage({super.key, required this.title, required this.children});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      leading: IconButton(
        tooltip: 'Back',
        icon: Icon(LucideIcons300.arrowLeft, color: context.lw.text),
        onPressed: () => context.pop(),
      ),
    ),
    body: Appear(
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            title,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 30,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 36),
          ...children,
        ],
      ),
    ),
  );
}

/// A titled setting with an optional status pill and one soft button.
class SettingsSection extends StatelessWidget {
  final String title;
  final String body;
  final String action;
  final VoidCallback onPressed;
  final bool? active;
  final String activeLabel;
  final String inactiveLabel;
  final bool busy;
  const SettingsSection({
    super.key,
    required this.title,
    required this.body,
    required this.action,
    required this.onPressed,
    this.active,
    this.activeLabel = 'Enabled',
    this.inactiveLabel = 'Disabled',
    this.busy = false,
  });

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 18,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          if (active != null)
            AnimatedContainer(
              duration: const Duration(milliseconds: 220),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
              decoration: BoxDecoration(
                color: active!
                    ? context.lw.brandMint.withValues(alpha: 0.2)
                    : context.lw.surfaceRaised,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                active! ? activeLabel : inactiveLabel,
                style: TextStyle(
                  color: active!
                      ? context.lw.brandGreenText
                      : context.lw.textMuted,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
        ],
      ),
      const SizedBox(height: 8),
      Text(
        body,
        style: TextStyle(
          color: context.lw.textMuted,
          fontSize: 16,
          height: 1.4,
        ),
      ),
      const SizedBox(height: 18),
      PressScale(
        child: SizedBox(
          height: 50,
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: context.lw.surfaceRaised,
              foregroundColor: context.lw.text,
              textStyle: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
              ),
            ),
            onPressed: busy ? null : onPressed,
            child: Text(action),
          ),
        ),
      ),
    ],
  );
}
