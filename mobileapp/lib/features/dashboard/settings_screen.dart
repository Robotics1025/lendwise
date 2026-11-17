import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import 'loan_widgets.dart';

class SettingsScreen extends StatefulWidget {
  final AppState appState;
  const SettingsScreen({super.key, required this.appState});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _busy = false;
  String? _error;
  String? _notice;

  /// Null while loading; empty when the API does not offer preferences yet.
  Map<String, bool>? _preferences;
  bool _preferencesAvailable = true;
  List<Map<String, dynamic>> _requests = [];
  String _version = '';

  /// Email receipts are offered only once the account has a verified email address.
  bool _emailVerified = false;

  static const _channels = [
    ('push', 'App notifications', 'Decisions, payouts and payment reminders'),
    ('sms', 'Text messages', 'Important updates by SMS'),
    ('email', 'Email', 'Receipts and statements by email'),
  ];

  @override
  void initState() {
    super.initState();
    _loadPreferences();
    _loadRequests();
    _loadEmailStatus();
    PackageInfo.fromPlatform()
        .then((info) {
          if (mounted) {
            setState(() => _version = '${info.version} (${info.buildNumber})');
          }
        })
        .catchError((Object _) {});
  }

  Future<void> _loadPreferences() async {
    try {
      final loaded = await widget.appState.notificationPreferences();
      if (!mounted) return;
      setState(() {
        _preferencesAvailable = loaded != null;
        _preferences = {
          for (final (key, _, _) in _channels) key: loaded?[key] != false,
        };
      });
    } catch (_) {
      if (mounted) setState(() => _preferencesAvailable = false);
    }
  }

  Future<void> _loadEmailStatus() async {
    try {
      final me = await widget.appState.api.request('GET', '/v1/me');
      final verified =
          me is Map &&
          me['email_verified'] == true &&
          '${me['email'] ?? ''}'.isNotEmpty;
      if (mounted) setState(() => _emailVerified = verified);
    } catch (_) {}
  }

  Future<void> _loadRequests() async {
    try {
      final requests = await widget.appState.dataRequests();
      if (mounted) setState(() => _requests = requests);
    } catch (_) {}
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await action();
    } on ApiException catch (error) {
      if (mounted) {
        setState(
          () => _error = error.status == 404
              ? 'This is not available yet. Please contact us and we will help.'
              : error.message,
        );
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleMarketing() => _run(
    () => widget.appState.setMarketing(!widget.appState.marketingSubscribed),
  );

  Future<void> _setChannel(String key, bool value) async {
    final previous = _preferences;
    final next = {...?_preferences, key: value};
    setState(() => _preferences = next);
    await _run(() async {
      try {
        await widget.appState.saveNotificationPreferences({
          ...next,
          'marketing': widget.appState.marketingSubscribed,
        });
      } catch (_) {
        if (mounted) setState(() => _preferences = previous);
        rethrow;
      }
    });
  }

  Future<void> _requestData(String kind) async {
    final deletion = kind == 'deletion';
    final sure = await confirmSheet(
      context,
      title: deletion ? 'Delete your account?' : 'Request a copy of your data?',
      body: deletion
          ? 'We will close your account and delete your data, except records the law requires us to keep. Any loan you still owe must be repaid first. We will confirm by SMS.'
          : 'We will prepare a copy of the personal data we hold about you and let you know when it is ready.',
      confirm: deletion ? 'Yes, delete my account' : 'Send request',
      cancel: 'Cancel',
      destructive: deletion,
    );
    if (!sure || !mounted) return;
    await _run(() async {
      final request = await widget.appState.requestData(kind);
      if (!mounted) return;
      setState(() {
        _requests = [request, ..._requests];
        _notice = request['due_at'] == null
            ? 'Request received.'
            : 'Request received. We will respond by ${shortDate(request['due_at'])}.';
      });
    });
  }

  Widget _heading(String text) => Padding(
    padding: const EdgeInsets.only(top: 26, bottom: 6),
    child: Text(
      text,
      style: TextStyle(
        color: context.lw.text,
        fontSize: 19,
        fontWeight: FontWeight.w700,
      ),
    ),
  );

  Widget _action(
    IconData icon,
    String title,
    String body,
    VoidCallback onTap, {
    bool danger = false,
  }) {
    final color = danger ? context.lw.danger : context.lw.text;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      enabled: !_busy,
      leading: Icon(icon, color: color),
      title: Text(
        title,
        style: TextStyle(color: color, fontWeight: FontWeight.w600),
      ),
      subtitle: Text(body, style: TextStyle(color: context.lw.textMuted)),
      trailing: Icon(LucideIcons400.chevronRight, color: context.lw.textMuted),
      onTap: onTap,
    );
  }

  @override
  Widget build(BuildContext context) {
    final marketing = widget.appState.marketingSubscribed;
    final preferences = _preferences;
    return DetailPage(
      title: 'Account settings',
      children: [
        _heading('Notifications'),
        if (preferences == null)
          const Padding(
            padding: EdgeInsets.all(12),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (!_preferencesAvailable)
          Text(
            'Notification choices will appear here soon. Important messages about your loan are always sent.',
            style: TextStyle(color: context.lw.textMuted, fontSize: 15),
          )
        else
          for (final (key, title, body) in _channels)
            if (key != 'email' || _emailVerified)
              SwitchListTile(
                key: ValueKey('pref-$key'),
                contentPadding: EdgeInsets.zero,
                activeThumbColor: context.lw.brandMint,
                title: Text(title, style: TextStyle(color: context.lw.text)),
                subtitle: Text(
                  body,
                  style: TextStyle(color: context.lw.textMuted),
                ),
                value: preferences[key] ?? true,
                onChanged: _busy ? null : (value) => _setChannel(key, value),
              ),
        SwitchListTile(
          key: const ValueKey('pref-marketing'),
          contentPadding: EdgeInsets.zero,
          activeThumbColor: context.lw.brandMint,
          title: Text(
            'Offers and news',
            style: TextStyle(color: context.lw.text),
          ),
          subtitle: Text(
            'Promotions and product news from LendWise',
            style: TextStyle(color: context.lw.textMuted),
          ),
          value: marketing,
          onChanged: _busy ? null : (_) => _toggleMarketing(),
        ),
        _heading('Your data'),
        _action(
          LucideIcons400.fileDown,
          'Request my data',
          'Get a copy of the data we hold about you',
          () => _requestData('access'),
        ),
        _action(
          LucideIcons400.userX,
          'Delete my account',
          'Close your account and erase your data',
          () => _requestData('deletion'),
          danger: true,
        ),
        _action(
          LucideIcons400.shield,
          'How we protect your data',
          'Read our data protection notice',
          () => context.push('/legal/data-protection'),
        ),
        for (final request in _requests)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${request['kind'] == 'deletion'
                        ? 'Deletion'
                        : request['kind'] == 'correction'
                        ? 'Correction'
                        : 'Copy of data'} · ${shortDate(request['created_at'])}',
                    style: TextStyle(color: context.lw.textMuted),
                  ),
                ),
                StatusChip('${request['status'] ?? 'received'}'),
              ],
            ),
          ),
        if (_notice != null)
          Padding(
            padding: const EdgeInsets.only(top: 14),
            child: NoticeBanner(
              icon: LucideIcons400.circleCheck,
              tone: Tone.positive,
              message: _notice!,
            ),
          ),
        ErrorLine(_error),
        if (_version.isNotEmpty) ...[
          const SizedBox(height: 30),
          Text(
            'App version $_version',
            style: TextStyle(color: context.lw.textMuted, fontSize: 14),
          ),
        ],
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
        icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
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
