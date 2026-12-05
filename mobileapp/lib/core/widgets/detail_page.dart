import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/support_contacts.dart';
import 'lendwise_ui.dart';

/// Opens a link outside the app. Tests replace it to record what was opened.
Future<bool> Function(Uri uri) openLink = (uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// Opens [uri], or tells the borrower it could not be opened.
Future<void> openOrExplain(BuildContext context, Uri uri) async {
  final messenger = ScaffoldMessenger.of(context);
  var opened = false;
  try {
    opened = await openLink(uri);
  } catch (_) {}
  if (!opened) {
    messenger.showSnackBar(
      const SnackBar(content: Text('We could not open that on this phone.')),
    );
  }
}

enum Tone { positive, neutral, warning, danger }

extension ToneColors on BuildContext {
  Color toneColor(Tone tone) => switch (tone) {
    Tone.positive => lw.brandGreenText,
    Tone.neutral => lw.textMuted,
    Tone.warning => lw.warning,
    Tone.danger => lw.danger,
  };

  Color toneWash(Tone tone) => switch (tone) {
    Tone.positive => lw.brandMint.withValues(alpha: isDark ? 0.16 : 0.14),
    Tone.neutral => lw.surfaceRaised,
    Tone.warning => lw.warning.withValues(alpha: isDark ? 0.18 : 0.10),
    Tone.danger => lw.danger.withValues(alpha: isDark ? 0.18 : 0.08),
  };
}

/// A page with a back arrow, a large title and scrolling content.
class DetailPage extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final List<Widget> actions;
  final Future<void> Function()? onRefresh;
  final Widget? bottom;
  final bool closeButton;
  const DetailPage({
    super.key,
    required this.title,
    required this.children,
    this.subtitle,
    this.actions = const [],
    this.onRefresh,
    this.bottom,
    this.closeButton = false,
  });

  @override
  Widget build(BuildContext context) {
    final list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 28),
      children: children,
    );
    // The title and subtitle stay fixed; only the content below scrolls.
    final header = Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 14),
      decoration: BoxDecoration(
        color: context.lw.surface,
        border: Border(bottom: BorderSide(color: context.lw.surfaceRaised)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 28,
              fontWeight: FontWeight.w700,
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 6),
            Text(
              subtitle!,
              style: TextStyle(
                color: context.lw.textMuted,
                fontSize: 16,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
    void back() {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/dashboard/home');
      }
    }

    return Scaffold(
      backgroundColor: context.lw.surface,
      appBar: AppBar(
        backgroundColor: context.lw.surface,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        leading: closeButton
            ? null
            : IconButton(
                tooltip: 'Back',
                icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
                onPressed: back,
              ),
        actions: [
          ...actions,
          if (closeButton)
            IconButton(
              tooltip: 'Close',
              icon: Icon(LucideIcons400.x, color: context.lw.text),
              onPressed: back,
            ),
        ],
      ),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            header,
            Expanded(
              child: Appear(
                child: onRefresh == null
                    ? list
                    : RefreshIndicator(
                        color: context.lwPrimary,
                        onRefresh: onRefresh!,
                        child: list,
                      ),
              ),
            ),
          ],
        ),
      ),
      // Actions sit in a fixed bar so they stay visible while the page scrolls.
      bottomNavigationBar: bottom == null
          ? null
          : DecoratedBox(
              decoration: BoxDecoration(
                color: context.lw.surface,
                border: Border(
                  top: BorderSide(color: context.lw.surfaceRaised),
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.05),
                    blurRadius: 16,
                    offset: const Offset(0, -4),
                  ),
                ],
              ),
              child: Material(
                type: MaterialType.transparency,
                child: SafeArea(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 10, 20, 12),
                    child: bottom,
                  ),
                ),
              ),
            ),
    );
  }
}

/// A rounded card with the soft shadow, optionally tappable.
class LwCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  const LwCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.onTap,
    this.color,
  });

  @override
  Widget build(BuildContext context) {
    final card = Material(
      color:
          color ??
          (context.isDark ? context.lw.surfaceRaised : context.lw.surface),
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(padding: padding, child: child),
      ),
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        boxShadow: color == null ? softShadow(context) : const [],
      ),
      child: onTap == null ? card : PressScale(child: card),
    );
  }
}

class StatusChip extends StatelessWidget {
  final String label;
  final Tone tone;
  const StatusChip(this.label, {super.key, this.tone = Tone.neutral});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: context.toneWash(tone),
      borderRadius: BorderRadius.circular(999),
    ),
    child: Text(
      label,
      style: TextStyle(
        color: context.toneColor(tone),
        fontSize: 13,
        fontWeight: FontWeight.w700,
      ),
    ),
  );
}

/// A label on the left and a value on the right.
class InfoRow extends StatelessWidget {
  final String label;
  final String value;
  final bool strong;
  const InfoRow(this.label, this.value, {super.key, this.strong = false});

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(color: context.lw.textMuted, fontSize: 15),
          ),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: TextStyle(
              color: context.lw.text,
              fontSize: strong ? 17 : 15,
              fontWeight: strong ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
        ),
      ],
    ),
  );
}

/// An icon in a soft circle, a title and a short explanation, for empty lists.
class EmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String body;
  final Widget? action;
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.body,
    this.action,
  });

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 12),
    child: Column(
      children: [
        CircleAvatar(
          radius: 38,
          backgroundColor: context.toneWash(Tone.positive),
          child: Icon(icon, size: 34, color: context.lw.brandGreenText),
        ),
        const SizedBox(height: 18),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 19,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          body,
          textAlign: TextAlign.center,
          style: TextStyle(
            color: context.lw.textMuted,
            fontSize: 15,
            height: 1.4,
          ),
        ),
        if (action != null) ...[const SizedBox(height: 20), action!],
      ],
    ),
  );
}

/// A coloured strip with an icon and a message, for warnings on a page.
class NoticeBanner extends StatelessWidget {
  final IconData icon;
  final String message;
  final Tone tone;
  final VoidCallback? onTap;
  const NoticeBanner({
    super.key,
    required this.icon,
    required this.message,
    this.tone = Tone.neutral,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) => Material(
    color: context.toneWash(tone),
    borderRadius: BorderRadius.circular(14),
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Icon(icon, color: context.toneColor(tone), size: 22),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                message,
                style: TextStyle(
                  color: context.toneColor(tone),
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  height: 1.35,
                ),
              ),
            ),
            if (onTap != null)
              Icon(
                LucideIcons400.chevronRight,
                color: context.toneColor(tone),
                size: 20,
              ),
          ],
        ),
      ),
    ),
  );
}

/// Call, WhatsApp and email buttons, from `support_contacts.dart`.
class ContactActions extends StatelessWidget {
  final String subject;
  const ContactActions({super.key, this.subject = 'LendWise help'});

  Widget _action(
    BuildContext context,
    IconData icon,
    String label,
    String detail,
    Uri uri,
  ) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: LwCard(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      onTap: () => openOrExplain(context, uri),
      child: Row(
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: context.toneWash(Tone.positive),
            child: Icon(icon, color: context.lw.brandGreenText, size: 22),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  detail,
                  style: TextStyle(color: context.lw.textMuted, fontSize: 14),
                ),
              ],
            ),
          ),
          Icon(LucideIcons400.chevronRight, color: context.lw.textMuted),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _action(
        context,
        LucideIcons400.phone,
        'Call us',
        SupportContacts.phone,
        SupportContacts.callUri,
      ),
      _action(
        context,
        LucideIcons400.messageCircle,
        'WhatsApp',
        'Chat with our team',
        SupportContacts.whatsappUri,
      ),
      _action(
        context,
        LucideIcons400.mail,
        'Email',
        SupportContacts.email,
        SupportContacts.emailUri(subject),
      ),
      Row(
        children: [
          Icon(LucideIcons400.clock, size: 16, color: context.lw.textMuted),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              SupportContacts.hours,
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
          ),
        ],
      ),
    ],
  );
}

/// A confirm sheet: a title, an explanation and two choices. Resolves true on confirm.
Future<bool> confirmSheet(
  BuildContext context, {
  required String title,
  required String body,
  required String confirm,
  String cancel = 'Not now',
  bool destructive = false,
}) async {
  final result = await showBlurSheet<bool>(
    context,
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(22, 22, 22, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            title,
            style: TextStyle(
              color: sheet.lw.text,
              fontSize: 21,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            body,
            style: TextStyle(
              color: sheet.lw.textMuted,
              fontSize: 16,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 22),
          destructive
              ? PressScale(
                  child: SizedBox(
                    height: 56,
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: sheet.lw.danger,
                        foregroundColor: sheet.isDark
                            ? sheet.lw.brandNavy
                            : Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(28),
                        ),
                        textStyle: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      onPressed: () => Navigator.of(sheet).pop(true),
                      child: Text(confirm),
                    ),
                  ),
                )
              : PrimaryButton(
                  label: confirm,
                  onPressed: () => Navigator.of(sheet).pop(true),
                ),
          const SizedBox(height: 6),
          TextButton(
            onPressed: () => Navigator.of(sheet).pop(false),
            child: Text(
              cancel,
              style: TextStyle(color: sheet.lw.text, fontSize: 16),
            ),
          ),
        ],
      ),
    ),
  );
  return result == true;
}
