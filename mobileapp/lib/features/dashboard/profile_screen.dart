import 'dart:io';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';

/// +256772123456 as people read it: 077-212-3456.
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

  Widget _row(IconData icon, String title, VoidCallback onTap) => ListTile(
    contentPadding: EdgeInsets.zero,
    textColor: context.lw.text,
    iconColor: context.lw.text,
    leading: Icon(icon, size: 27),
    title: Text(
      title,
      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
    ),
    trailing: const Icon(LucideIcons300.chevronRight),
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
                    LucideIcons300.userRound,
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
                      LucideIcons300.plus,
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
  Widget build(BuildContext context) => SafeArea(
    child: Appear(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(22, 14, 22, 22),
        children: [
          Center(
            child: Text(
              'Profile',
              style: TextStyle(
                color: context.lw.text,
                fontSize: 18,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          const SizedBox(height: 18),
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
          _row(
            LucideIcons300.circleUserRound,
            'Verify identity',
            () => context.push('/kyc/documents'),
          ),
          _row(
            LucideIcons300.settings,
            'Account settings',
            () => context.push('/profile/settings'),
          ),
          _row(
            LucideIcons300.lockKeyhole,
            'Login & Security',
            () => context.push('/profile/security'),
          ),
          _divider(),
          _heading('About us'),
          _row(
            LucideIcons300.messageCircleQuestion,
            'Help center',
            () => context.push('/profile/help'),
          ),
          _row(
            LucideIcons300.thumbsUp,
            'Rate us',
            () => ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text(
                  'You can rate LendWise once it is on the Play Store.',
                ),
              ),
            ),
          ),
          _row(
            LucideIcons300.shield,
            'Privacy policy',
            () => context.push('/profile/privacy'),
          ),
          _row(
            LucideIcons300.badgeCheck,
            'Terms & conditions',
            () => context.push('/profile/terms'),
          ),
          _divider(),
          _row(LucideIcons300.logOut, 'Log out', () async {
            final router = GoRouter.of(context);
            await widget.appState.signOut();
            router.go('/auth/login');
          }),
          if (_version.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(
                'App version: $_version',
                style: TextStyle(color: context.lw.textMuted, fontSize: 16),
              ),
            ),
        ],
      ),
    ),
  );
}
