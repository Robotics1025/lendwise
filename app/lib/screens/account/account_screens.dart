import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../home/floating_nav.dart';

Color _rowInk(BuildContext c) => c.c(0x211A25);
Color _rowIcon(BuildContext c) =>
    c.isDark ? const Color(0xFFD8A7F2) : const Color(0xFF6D2699);

/// A white card of rows separated by hairlines, as on A1 and A2.
class SettingsCard extends StatelessWidget {
  const SettingsCard({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
    decoration: BoxDecoration(
      color: context.lw.surface,
      borderRadius: BorderRadius.circular(24),
    ),
    child: Column(
      children: [
        for (var i = 0; i < children.length; i++) ...[
          if (i > 0)
            Padding(
              padding: const EdgeInsets.only(left: 46),
              child: Container(height: 1, color: context.c(0xF1EDF2)),
            ),
          children[i],
        ],
      ],
    ),
  );
}

/// One row: tinted icon circle, title, optional detail, chevron or switch.
class SettingsRow extends StatelessWidget {
  const SettingsRow({
    super.key,
    required this.icon,
    required this.title,
    this.detail,
    this.onTap,
    this.toggle,
    this.onToggle,
    this.danger = false,
    this.trailingText,
    this.titleSize = 14,
    this.tile,
  });

  /// Figma A2: a 38 px square tile tinted with this colour at 12%, icon in it.
  final Color? tile;

  final String? icon;
  final String title;
  final String? detail;
  final VoidCallback? onTap;
  final bool? toggle;
  final ValueChanged<bool>? onToggle;
  final bool danger;
  final String? trailingText;
  final double titleSize;

  @override
  Widget build(BuildContext context) {
    final titleColor = danger
        ? (tile != null ? context.c(0xD93F3F) : context.c(0x9B3B53))
        : _rowInk(context);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: toggle != null ? () => onToggle?.call(!toggle!) : onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 54),
        child: Row(
          children: [
            if (icon != null && tile != null) ...[
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: tile!.withValues(alpha: context.isDark ? 0.24 : 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: LwSvg(
                  icon!,
                  width: 19,
                  height: 19,
                  color: context.isDark && tile!.computeLuminance() < 0.05
                      ? context.lw.ink
                      : tile,
                ),
              ),
              const SizedBox(width: 14),
            ] else if (icon != null) ...[
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: danger ? context.c(0xFAEDF0) : context.c(0xF1E8F6),
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: LwSvg(
                  icon!,
                  width: 20,
                  height: 20,
                  color: danger ? context.c(0x9B3B53) : _rowIcon(context),
                ),
              ),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: lwText(
                        titleSize,
                        weight: FontWeight.w600,
                        color: titleColor,
                        height: 1.3,
                      ),
                    ),
                    if (detail != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        detail!,
                        style: lwText(
                          titleSize > 14 ? 13 : 11,
                          color: context.lw.inkSoft,
                          height: 1.3,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            if (trailingText != null)
              Text(
                trailingText!,
                style: lwText(14, color: context.lw.inkSoft, height: 1.3),
              )
            else if (toggle != null)
              LwSwitch(value: toggle!, onChanged: onToggle)
            else if ((!danger || tile != null) && onTap != null)
              LwSvg(
                'acc_chev',
                width: 20,
                height: 20,
                color: context.c(0x655B6D),
              ),
          ],
        ),
      ),
    );
  }
}

/// "Profile / Fingerprint switch": 50 × 30 purple pill.
class LwSwitch extends StatelessWidget {
  const LwSwitch({super.key, required this.value, this.onChanged});

  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => Semantics(
    toggled: value,
    child: GestureDetector(
      onTap: onChanged == null ? null : () => onChanged!(!value),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: 50,
        height: 30,
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          color: value ? const Color(0xFF7832A1) : context.c(0xE4E9E6),
          borderRadius: BorderRadius.circular(15),
        ),
        child: AnimatedAlign(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOutCubic,
          alignment: value ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            width: 24,
            height: 24,
            decoration: const BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
            ),
          ),
        ),
      ),
    ),
  );
}

class _RoundBack extends StatelessWidget {
  const _RoundBack({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'Back',
    child: LwPressable(
      onTap: onTap,
      child: Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          color: context.c(0xE9E5EC),
          shape: BoxShape.circle,
        ),
        alignment: Alignment.center,
        child: LwSvg(
          'acc_back',
          width: 20,
          height: 20,
          color: _rowInk(context),
        ),
      ),
    ),
  );
}

/// Grey page with a centred title and the round back button.
class _TitledPage extends StatelessWidget {
  const _TitledPage({
    required this.title,
    required this.onBack,
    required this.children,
  });

  final String title;
  final VoidCallback onBack;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.page,
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          SizedBox(
            height: 44,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: _RoundBack(onTap: onBack),
                ),
                Text(
                  title,
                  style: lwText(
                    20,
                    weight: FontWeight.w700,
                    color: _rowInk(context),
                    height: 1.3,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 17),
          ...children,
        ],
      ),
    ),
  );
}

/// A1 "Profile".
/// Where the borrower is with the ID check, for the account header badge.
enum IdState { notStarted, pending, confirmed, rejected }

class AccountScreen extends StatelessWidget {
  const AccountScreen({
    super.key,
    required this.name,
    required this.phone,
    required this.idState,
    required this.level,
    required this.referralCode,
    required this.paymentSummary,
    required this.fingerprint,
    required this.onFingerprint,
    required this.onBack,
    required this.onOpen,
    required this.onLogOut,
    this.avatar,
  });

  final String name;
  final String phone;
  final IdState idState;
  final int level;
  final String referralCode;
  final String paymentSummary;
  final bool fingerprint;
  /// Asks to turn fingerprint unlock on or off; completes with the new setting.
  final Future<bool> Function(bool) onFingerprint;
  final VoidCallback onBack;

  /// Opens a sub page by its key: details, level, payments, security,
  /// settings, invite, help, legal.
  final ValueChanged<String> onOpen;
  final VoidCallback onLogOut;
  final ImageProvider? avatar;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: c.page,
      extendBody: true,
      bottomNavigationBar: const FloatingNav(current: NavTab.account),
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: EdgeInsets.fromLTRB(
            20,
            8,
            20,
            120 + MediaQuery.paddingOf(context).bottom,
          ),
          children: [
            SizedBox(
              height: 44,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: _RoundBack(onTap: onBack),
                  ),
                  Text(
                    'Profile',
                    style: lwText(
                      20,
                      weight: FontWeight.w700,
                      color: _rowInk(context),
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 17),
            LwPressable(
              // Profile details exist only once onboarding is done.
              onTap: () => onOpen(idState == IdState.confirmed ? 'details' : 'verify'),
              child: Container(
                height: 76,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(23),
                ),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 22,
                      backgroundColor: c.lavender,
                      backgroundImage: avatar,
                      child: avatar == null
                          ? LwSvg('nav_account', width: 22, height: 22, color: c.inkPurple)
                          : null,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name.isEmpty ? 'Your account' : name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: lwText(
                              17,
                              weight: FontWeight.w700,
                              color: _rowInk(context),
                              height: 1.3,
                            ),
                          ),
                          Text(
                            phone,
                            style: lwText(14, color: c.inkSoft, height: 1.3),
                          ),
                        ],
                      ),
                    ),
                    _IdBadge(state: idState),
                    const SizedBox(width: 8),
                    LwSvg(
                      'acc_chev',
                      width: 20,
                      height: 20,
                      color: context.c(0x655B6D),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            LwPressable(
              onTap: () => onOpen('level'),
              child: Container(
                height: 86,
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  color: const Color(0xFF261633),
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(
                        color: Color(0xFF493057),
                        shape: BoxShape.circle,
                      ),
                      alignment: Alignment.center,
                      child: const LwSvg(
                        'acc_level_star',
                        width: 20,
                        height: 20,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'My level',
                            style: lwText(
                              16,
                              weight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Level $level · View your progress',
                            style: lwText(12, color: const Color(0xFFE5D5EA)),
                          ),
                        ],
                      ),
                    ),
                    Container(
                      height: 34,
                      padding: const EdgeInsets.only(left: 11, right: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xFF4A3159),
                        borderRadius: BorderRadius.circular(17),
                      ),
                      child: Row(
                        children: [
                          Text(
                            'View',
                            style: lwText(
                              12,
                              weight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(width: 4),
                          const LwSvg('acc_next', width: 20, height: 20),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            SettingsCard(
              children: [
                SettingsRow(
                  icon: 'acc_card',
                  title: 'Payment methods',
                  detail: paymentSummary,
                  onTap: () => onOpen('payments'),
                ),
                SettingsRow(
                  icon: 'acc_lock',
                  title: 'Security',
                  detail: 'PIN and fingerprint',
                  onTap: () => onOpen('security'),
                ),
                SettingsRow(
                  icon: 'acc_bell',
                  title: 'Settings',
                  detail: 'Notifications and your data',
                  onTap: () => onOpen('settings'),
                ),
                SettingsRow(
                  icon: 'acc_gift',
                  title: 'Invite friends',
                  detail: 'Your code: $referralCode',
                  onTap: () => onOpen('invite'),
                ),
                SettingsRow(
                  icon: 'acc_finger',
                  title: 'Unlock with fingerprint',
                  detail: 'Use your fingerprint instead of your PIN',
                  toggle: fingerprint,
                  onToggle: onFingerprint,
                ),
              ],
            ),
            const SizedBox(height: 16),
            SettingsCard(
              children: [
                SettingsRow(
                  icon: 'acc_help',
                  title: 'Help and support',
                  onTap: () => onOpen('help'),
                ),
                SettingsRow(
                  icon: 'acc_doc',
                  title: 'Terms, privacy and loan agreement',
                  titleSize: 13,
                  onTap: () => onOpen('legal'),
                ),
                SettingsRow(
                  icon: 'acc_logout',
                  title: 'Log out',
                  danger: true,
                  onTap: onLogOut,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// A2 "Settings".
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({
    super.key,
    required this.addressSummary,
    required this.paymentSummary,
    required this.fingerprint,
    required this.onFingerprint,
    required this.onBack,
    required this.onOpen,
    required this.onLogOut,
    required this.version,
  });

  final String addressSummary;
  final String paymentSummary;
  final bool fingerprint;
  /// Asks to turn fingerprint unlock on or off; completes with the new setting.
  final Future<bool> Function(bool) onFingerprint;
  final VoidCallback onBack;

  /// details, address, payments, pin, ai, data, correct, delete,
  /// privacy, terms, agreement, dataNotice, rate.
  final ValueChanged<String> onOpen;
  final VoidCallback onLogOut;
  final String version;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _push = true;
  bool _sms = true;
  bool _email = true;
  bool _offers = false;
  late bool _finger = widget.fingerprint;

  @override
  Widget build(BuildContext context) {
    Widget heading(String t) => Padding(
      padding: const EdgeInsets.only(top: 12, bottom: 12),
      child: Text(
        t,
        style: lwText(13, weight: FontWeight.w700, color: context.c(0x655B6D), height: 1.3),
      ),
    );
    const blue = Color(0xFF2563EB);
    const dark = Color(0xFF261633);
    const amber = Color(0xFFE89B16);
    const grey = Color(0xFF655B6D);
    const red = Color(0xFFD93F3F);
    SettingsRow row(
      String icon,
      Color tile,
      String t, {
      String? d,
      String? key,
      bool? toggle,
      ValueChanged<bool>? on,
      bool danger = false,
    }) => SettingsRow(
      icon: icon,
      tile: tile,
      title: t,
      detail: d,
      titleSize: 16,
      danger: danger,
      onTap: key == null ? null : () => widget.onOpen(key),
      toggle: toggle,
      onToggle: on,
    );
    return _TitledPage(
      title: 'Settings',
      onBack: widget.onBack,
      children: [
        heading('ACCOUNT'),
        SettingsCard(
          children: [
            row('st_person', blue, 'Personal details', d: 'Name, date of birth, email', key: 'details'),
            row('st_pin', blue, 'Home address', d: widget.addressSummary, key: 'address'),
            row('st_card', blue, 'Payment methods', d: widget.paymentSummary, key: 'payments'),
          ],
        ),
        heading('SECURITY'),
        SettingsCard(
          children: [
            row('st_lock', dark, 'Change PIN', key: 'pin'),
            row(
              'st_finger',
              dark,
              'Unlock with fingerprint',
              d: 'Instead of typing your PIN',
              toggle: _finger,
              on: (v) async {
                final on = await widget.onFingerprint(v);
                if (mounted) setState(() => _finger = on);
              },
            ),
          ],
        ),
        const SizedBox(height: 12),
        LwPressable(
          onTap: () => widget.onOpen('ai'),
          child: Container(
            height: 67,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: context.lw.surface,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                Container(
                  width: 39,
                  height: 39,
                  decoration: BoxDecoration(
                    color: context.c(0xF2E7F7),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  alignment: Alignment.center,
                  child: LwSvg('st_spark', width: 21, height: 21, color: _rowIcon(context)),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('AI features',
                          style: lwText(15, weight: FontWeight.w700, color: context.c(0x241A2A))),
                      const SizedBox(height: 4),
                      Text('Manage assistant access and chat history',
                          style: lwText(12, color: context.c(0x655B6D))),
                    ],
                  ),
                ),
                LwSvg('st_right', width: 18, height: 18, color: _rowIcon(context)),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        heading('NOTIFICATIONS'),
        SettingsCard(
          children: [
            row('st_bell', amber, 'App notifications',
                d: 'Decisions, payouts and payment reminders',
                toggle: _push, on: (v) => setState(() => _push = v)),
            row('st_sms', amber, 'SMS',
                d: 'Payment reminders by text', toggle: _sms, on: (v) => setState(() => _sms = v)),
            row('st_mail', amber, 'Email',
                d: 'Receipts and statements by email',
                toggle: _email, on: (v) => setState(() => _email = v)),
            row('st_tag', amber, 'Offers and news',
                d: 'Promotions and product news from LendWise',
                toggle: _offers, on: (v) => setState(() => _offers = v)),
          ],
        ),
        heading('PRIVACY AND YOUR DATA'),
        SettingsCard(
          children: [
            row('st_download', grey, 'Request my data',
                d: 'Get a copy of the data we hold about you', key: 'data'),
            row('st_pencil', grey, 'Correct my details',
                d: 'Ask us to fix something that is wrong', key: 'correct'),
            row('st_trash', red, 'Delete my account',
                d: 'Close your account and erase your data', key: 'delete', danger: true),
          ],
        ),
        heading('LEGAL'),
        SettingsCard(
          children: [
            row('st_shield', grey, 'Privacy policy', key: 'privacy'),
            row('st_doc', grey, 'Terms of service', key: 'terms'),
            row('st_doc', grey, 'Loan agreement', key: 'agreement'),
            row('st_shield', grey, 'Data protection notice', key: 'dataNotice'),
          ],
        ),
        heading('ABOUT'),
        SettingsCard(
          children: [
            row('st_star', amber, 'Rate LendWise', key: 'rate'),
            SettingsRow(
              icon: 'st_info',
              tile: grey,
              title: 'App version',
              titleSize: 16,
              trailingText: widget.version,
            ),
          ],
        ),
        const SizedBox(height: 12),
        LwPressable(
          onTap: widget.onLogOut,
          child: Container(
            height: 56,
            decoration: BoxDecoration(
              color: context.lw.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: context.c(0xEBE6ED), width: 1.5),
            ),
            alignment: Alignment.center,
            child: Text('Log out',
                style: lwText(17, weight: FontWeight.w600, color: context.c(0xD93F3F), height: 1.3)),
          ),
        ),
      ],
    );
  }
}

class PaymentNumber {
  const PaymentNumber(this.display, this.label, {this.main = false});

  final String display;
  final String label;
  final bool main;
}

/// A3 "Payment methods".
class PaymentMethodsScreen extends StatelessWidget {
  const PaymentMethodsScreen({
    super.key,
    required this.numbers,
    required this.onBack,
    required this.onAdd,
  });

  final List<PaymentNumber> numbers;
  final VoidCallback onBack;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return _TitledPage(
      title: 'Payment methods',
      onBack: onBack,
      children: [
        Text(
          'Your loans are always sent to your own number. You can repay from any of these.',
          style: lwText(15, color: c.inkSoft, height: 1.3),
        ),
        const SizedBox(height: 18),
        SettingsCard(
          children: [
            for (final n in numbers)
              Row(
                children: [
                  Expanded(
                    child: SettingsRow(
                      icon: 'acc_card',
                      title: n.display,
                      detail: n.label,
                    ),
                  ),
                  if (n.main)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: context.c(0xF1E8F6),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        'Main',
                        style: lwText(
                          12,
                          weight: FontWeight.w600,
                          color: context.isDark
                              ? const Color(0xFFE4B7FF)
                              : const Color(0xFF65218B),
                        ),
                      ),
                    ),
                ],
              ),
          ],
        ),
        const SizedBox(height: 16),
        LwPressable(
          onTap: onAdd,
          child: Container(
            height: 54,
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(18),
            ),
            alignment: Alignment.center,
            child: Text(
              '+  Add a number for repaying',
              style: lwText(
                15,
                weight: FontWeight.w700,
                color: context.isDark
                    ? const Color(0xFFDCB0F4)
                    : const Color(0xFF612785),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// A4 "Security".
class SecurityScreen extends StatefulWidget {
  const SecurityScreen({
    super.key,
    required this.fingerprint,
    required this.onFingerprint,
    required this.onChangePin,
    required this.onScamTips,
    required this.onBack,
  });

  final bool fingerprint;
  /// Asks to turn fingerprint unlock on or off; completes with the new setting.
  final Future<bool> Function(bool) onFingerprint;
  final VoidCallback onChangePin;
  final VoidCallback onScamTips;
  final VoidCallback onBack;

  @override
  State<SecurityScreen> createState() => _SecurityScreenState();
}

class _SecurityScreenState extends State<SecurityScreen> {
  late bool _finger = widget.fingerprint;

  @override
  Widget build(BuildContext context) => _TitledPage(
    title: 'Security',
    onBack: widget.onBack,
    children: [
      SettingsCard(
        children: [
          SettingsRow(
            icon: 'acc_finger',
            title: 'Unlock with fingerprint',
            detail: 'Use your fingerprint instead of your PIN',
            toggle: _finger,
            onToggle: (v) async {
              final on = await widget.onFingerprint(v);
              if (mounted) setState(() => _finger = on);
            },
          ),
          SettingsRow(
            icon: 'acc_lock',
            title: 'Change PIN',
            onTap: widget.onChangePin,
          ),
        ],
      ),
      const SizedBox(height: 16),
      SettingsCard(
        children: [
          SettingsRow(
            icon: 'acc_help',
            title: 'Stay safe from scams',
            detail: 'LendWise will never ask for your PIN by phone, SMS or WhatsApp.',
            onTap: widget.onScamTips,
          ),
        ],
      ),
    ],
  );
}

/// A5 "Invite friends".
class InviteScreen extends StatelessWidget {
  const InviteScreen({super.key, required this.code, required this.onBack});

  final String code;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF612785);
    return _TitledPage(
      title: 'Invite friends',
      onBack: onBack,
      children: [
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            children: [
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  color: context.c(0xF1E8F6),
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: LwSvg(
                  'acc_gift',
                  width: 30,
                  height: 30,
                  color: _rowIcon(context),
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'Share LendWise',
                style: lwText(
                  22,
                  weight: FontWeight.w700,
                  color: _rowInk(context),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Share your referral code. Your friend can enter it when they create a LendWise account.',
                textAlign: TextAlign.center,
                style: lwText(14, color: c.inkSoft, height: 1.35),
              ),
              const SizedBox(height: 20),
              Text(
                'YOUR CODE',
                style: lwText(
                  12,
                  weight: FontWeight.w700,
                  color: purple,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: context.c(0xF2E7F7),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  code,
                  style: lwText(
                    26,
                    weight: FontWeight.w700,
                    color: _rowInk(context),
                  ).copyWith(letterSpacing: 2),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 22),
        LwButton(
          label: 'Share my code',
          height: 56,
          fontSize: 17,
          onPressed: () => SharePlus.instance.share(
            ShareParams(
              text:
                  'Join me on LendWise. Use my invite code $code when you sign up.',
            ),
          ),
        ),
      ],
    );
  }
}

/// A6 "Personal details".
class PersonalDetailsScreen extends StatelessWidget {
  const PersonalDetailsScreen({
    super.key,
    required this.fullName,
    required this.dateOfBirth,
    required this.nin,
    required this.phone,
    required this.email,
    required this.onBack,
    required this.onChangePhoto,
    this.onCorrect,
    this.onEmail,
    this.avatar,
  });

  final String fullName;
  final String dateOfBirth;
  final String nin;
  final String phone;
  final String email;
  final VoidCallback onBack;

  /// May return a Future; the link shows progress while the photo uploads.
  final VoidCallback onChangePhoto;

  /// "Correct my details": ID details can only be changed by the team.
  final VoidCallback? onCorrect;
  final VoidCallback? onEmail;
  final ImageProvider? avatar;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1);
    final hint = context.c(0x655B6D);
    Widget heading(String t) => Padding(
          padding: const EdgeInsets.only(top: 14, bottom: 14),
          child: Text(t, style: lwText(13, weight: FontWeight.w700, color: hint, height: 1.3)),
        );
    Widget row(String v, String k, {VoidCallback? onTap}) {
      final empty = v.trim().isEmpty;
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 13),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      empty ? 'Not added yet' : v,
                      style: lwText(16,
                          weight: FontWeight.w600,
                          color: empty ? hint : _rowInk(context),
                          height: 1.3),
                    ),
                    const SizedBox(height: 1),
                    Text(k, style: lwText(13, color: hint, height: 1.3)),
                  ],
                ),
              ),
              if (onTap != null) LwSvg('pd_chev', width: 20, height: 20, color: purple),
            ],
          ),
        ),
      );
    }

    return _TitledPage(
      title: 'Personal details',
      onBack: onBack,
      children: [
        const SizedBox(height: 14),
        Center(
          child: Column(
            children: [
              CircleAvatar(
                radius: 48,
                backgroundColor: c.lavender,
                backgroundImage: avatar,
                child: avatar == null
                    ? LwSvg('nav_account', width: 42, height: 42, color: c.inkPurple)
                    : null,
              ),
              const SizedBox(height: 8),
              LwPressable(
                onTap: onChangePhoto,
                child: Builder(
                  builder: (context) => Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (LwBusy.of(context))
                        LwDots(color: purple, size: 5)
                      else
                        LwSvg('pd_camera', width: 16, height: 16, color: purple),
                      const SizedBox(width: 6),
                      Text('Change profile photo',
                          style: lwText(14, weight: FontWeight.w600, color: purple, height: 1.3)),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        heading('FROM YOUR NATIONAL ID'),
        SettingsCard(
          children: [
            row(fullName, 'Full name', onTap: onCorrect),
            row(dateOfBirth, 'Date of birth'),
            row(nin, 'National ID number'),
          ],
        ),
        heading('CONTACT'),
        SettingsCard(
          children: [
            row(phone, 'Phone · sign-in and payouts'),
            row(email, 'Email · receipts only', onTap: onEmail),
          ],
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: context.c(0xF1E8F6),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              LwSvg('pd_info', width: 18, height: 18, color: purple),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Details from your ID can only be changed by our team. Use “Correct my details” in Settings.',
                  style: lwText(13,
                      weight: FontWeight.w500, color: context.c(0x261633), height: 1.3),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// AC4 / AC7 confirmation sheets. Returns true for the confirmed action.
Future<bool> showConfirmSheet(
  BuildContext context, {
  required String icon,
  required Color badge,
  required String title,
  required String body,
  required String confirm,
}) async {
  final c = context.lw;
  final ok = await showModalBottomSheet<bool>(
    context: lwNavigatorKey.currentContext ?? context,
    backgroundColor: c.sheet,
    barrierColor: c.shade,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) => SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 12, 24, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 5,
              decoration: BoxDecoration(
                color: ctx.c(0xEBE6ED),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
            const SizedBox(height: 14),
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(color: badge, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: LwSvg(icon, width: 26, height: 26),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              textAlign: TextAlign.center,
              style: lwText(
                22,
                weight: FontWeight.w700,
                color: _rowInk(ctx),
                height: 1.35,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              body,
              textAlign: TextAlign.center,
              style: lwText(15, color: ctx.lw.inkSoft, height: 1.35),
            ),
            const SizedBox(height: 18),
            LwPressable(
              onTap: () => Navigator.of(ctx).pop(true),
              child: Container(
                height: 58,
                decoration: BoxDecoration(
                  color: const Color(0xFFE5484D),
                  borderRadius: BorderRadius.circular(29),
                ),
                alignment: Alignment.center,
                child: Text(
                  confirm,
                  style: lwText(
                    17,
                    weight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            LwButton(
              label: 'Cancel',
              kind: LwButtonKind.outline,
              height: 58,
              radius: 29,
              fontSize: 17,
              onPressed: () => Navigator.of(ctx).pop(false),
            ),
          ],
        ),
      ),
    ),
  );
  return ok ?? false;
}

/// "Verify ID", "ID pending", "ID confirmed" or "Fix your ID" on the account header.
class _IdBadge extends StatelessWidget {
  const _IdBadge({required this.state});

  final IdState state;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final (String label, Color fill, Color ink) = switch (state) {
      IdState.confirmed => (
          'ID confirmed',
          context.c(0xF1E8F6),
          dark ? const Color(0xFFE4B7FF) : const Color(0xFF65218B),
        ),
      IdState.pending => (
          'ID pending',
          context.c(0xFFF0C9),
          dark ? const Color(0xFFFFDA72) : const Color(0xFF795004),
        ),
      IdState.rejected => (
          'Fix your ID',
          context.c(0xFFE1E6),
          dark ? const Color(0xFFFFB3C0) : const Color(0xFF861A38),
        ),
      IdState.notStarted => (
          'Verify ID',
          LwColors.yellow,
          const Color(0xFF281B2D),
        ),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(20)),
      child: Text(label, style: lwText(12, weight: FontWeight.w600, color: ink, height: 1.3)),
    );
  }
}
