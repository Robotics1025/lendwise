import 'dart:io';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/models/user_model.dart';
import '../../core/config/support_contacts.dart';
import '../../core/widgets/detail_page.dart';
import '../../providers/app_state.dart';

/// +256772123456 as people read it: 077-212-3456.
/// A short, readable account number for support calls.
String lendwiseId(String accountId) {
  final letters = accountId.replaceAll(RegExp(r'[^0-9A-Za-z]'), '');
  final short = letters.length > 8 ? letters.substring(0, 8) : letters;
  return short.toUpperCase();
}

String localPhone(String international) {
  if (!international.startsWith('+256') || international.length != 13) {
    return international;
  }
  final digits = '0${international.substring(4)}';
  return '${digits.substring(0, 3)}-${digits.substring(3, 6)}-${digits.substring(6)}';
}

class ProfileScreen extends StatefulWidget {
  final AppState appState;
  const ProfileScreen({super.key, required this.appState});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  String? _avatar;
  String _version = '';

  @override
  void initState() {
    super.initState();
    widget.appState.avatarPath.then((path) {
      if (mounted && path != null && File(path).existsSync()) {
        setState(() => _avatar = path);
      }
    });
    PackageInfo.fromPlatform()
        .then((info) {
          if (mounted) setState(() => _version = info.version);
        })
        .catchError((Object _) {});
  }

  /// The photo stays on this phone; the API has no profile picture.
  Future<void> _pickAvatar() async {
    final picked = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 80,
      maxWidth: 800,
    );
    if (picked == null) return;
    final folder = await getApplicationDocumentsDirectory();
    final target =
        '${folder.path}/avatar-${DateTime.now().millisecondsSinceEpoch}.jpg';
    await File(picked.path).copy(target);
    await widget.appState.setAvatarPath(target);
    if (mounted) setState(() => _avatar = target);
  }

  Widget _heading(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 4),
    child: Text(
      text,
      style: TextStyle(color: context.lw.textMuted, fontSize: 16),
    ),
  );

  Widget _row(
    DuoIcon icon,
    String title,
    VoidCallback? onTap, {
    IconTone tone = IconTone.navy,
    String? value,
  }) => ListTile(
    contentPadding: EdgeInsets.zero,
    minVerticalPadding: 10,
    textColor: context.lw.text,
    iconColor: context.lw.textMuted,
    leading: IconTile(icon, tone: tone, size: 44, raised: false),
    title: Text(
      title,
      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
    ),
    trailing: value != null
        ? Text(
            value,
            style: TextStyle(
              color: context.lw.textMuted,
              fontSize: 16,
              fontWeight: FontWeight.w600,
            ),
          )
        : const Icon(LucideIcons400.chevronRight),
    onTap: onTap,
  );

  Widget _divider() => Divider(height: 26, color: context.lw.surfaceRaised);

  Widget _avatarButton() {
    final path = _avatar;
    return Center(
      child: Stack(
        children: [
          CircleAvatar(
            radius: 50,
            backgroundColor: context.lw.surfaceRaised,
            backgroundImage: path == null ? null : FileImage(File(path)),
            child: path != null
                ? null
                : Icon(
                    LucideIcons400.userRound,
                    size: 58,
                    color: context.lw.text,
                  ),
          ),
          Positioned(
            right: 0,
            bottom: 0,
            child: PressScale(
              child: Semantics(
                button: true,
                label: 'Add a profile photo',
                child: GestureDetector(
                  onTap: _pickAvatar,
                  child: CircleAvatar(
                    radius: 16,
                    backgroundColor: context.lw.brandMint,
                    child: Icon(
                      LucideIcons400.plus,
                      size: 20,
                      color: context.lw.brandNavy,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.appState.currentUser;
    final verified = user.kycStatus == KycStatus.verified;
    return SafeArea(
      child: Column(
        children: [
          // The title stays put; only the page below it scrolls.
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(
              color: context.lw.surface,
              border: Border(
                bottom: BorderSide(color: context.lw.surfaceRaised),
              ),
            ),
            child: Text(
              'Profile',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 18,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          Expanded(
            child: Appear(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
                children: [
                  _avatarButton(),
                  const SizedBox(height: 14),
                  if (widget.appState.currentUser.fullName != 'Welcome') ...[
                    Center(
                      child: Text(
                        widget.appState.currentUser.fullName.toUpperCase(),
                        style: TextStyle(
                          color: context.lw.text,
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(height: 4),
                  ],
                  Center(
                    child: Text(
                      localPhone(widget.appState.phoneNumber),
                      style: TextStyle(
                        color: context.lw.text,
                        fontSize: 22,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(height: 30),
                  _heading('My account'),
                  if (verified) ...[
                    _row(
                      PhosphorIconsDuotone.identificationCard,
                      'LendWise ID',
                      null,
                      value: lendwiseId(user.id),
                    ),
                    _row(
                      PhosphorIconsDuotone.trendUp,
                      'Credit level',
                      () => context.push('/credit/level'),
                      tone: IconTone.teal,
                    ),
                    _row(
                      PhosphorIconsDuotone.deviceMobile,
                      'Payment methods',
                      () => context.push('/profile/payment-methods'),
                      tone: IconTone.green,
                    ),
                  ] else
                    _row(
                      PhosphorIconsDuotone.sealCheck,
                      user.kycStatus == KycStatus.pending
                          ? 'ID check in progress'
                          : 'Verify identity',
                      () => context.push('/kyc/documents'),
                      tone: IconTone.green,
                    ),
                  _row(
                    PhosphorIconsDuotone.gear,
                    'Account settings',
                    () => context.push('/profile/settings'),
                  ),
                  _row(
                    PhosphorIconsDuotone.lockKey,
                    'Login & Security',
                    () => context.push('/profile/security'),
                  ),
                  _divider(),
                  _heading('About us'),
                  _row(
                    PhosphorIconsDuotone.chatCircleText,
                    'Help center',
                    () => context.push('/profile/help'),
                  ),
                  _row(
                    PhosphorIconsDuotone.thumbsUp,
                    'Rate us',
                    () => openOrExplain(context, AppListing.playStore),
                  ),
                  _row(
                    PhosphorIconsDuotone.shieldCheck,
                    'Privacy policy',
                    () => context.push('/legal/privacy'),
                  ),
                  _row(
                    PhosphorIconsDuotone.fileText,
                    'Terms & conditions',
                    () => context.push('/legal/terms'),
                  ),
                  _divider(),
                  _row(
                    PhosphorIconsDuotone.signOut,
                    'Log out',
                    tone: IconTone.danger,
                    () async {
                      final router = GoRouter.of(context);
                      await widget.appState.signOut();
                      router.go('/auth/login');
                    },
                  ),
                  if (_version.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        'App version: $_version',
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 16,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
