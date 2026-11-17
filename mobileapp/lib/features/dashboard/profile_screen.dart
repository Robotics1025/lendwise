import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/widgets/brand_icons.dart';
import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/models/user_model.dart';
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

/// Lets the borrower choose a photo from the gallery, at most 1024 px on a side.
Future<Uint8List?> pickAvatarFromGallery() async {
  final picked = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    imageQuality: 85,
    maxWidth: 1024,
    maxHeight: 1024,
  );
  return picked?.readAsBytes();
}

class ProfileScreen extends StatefulWidget {
  final AppState appState;

  /// Chooses the photo to upload; the gallery picker unless a test fakes it.
  final Future<Uint8List?> Function() pickAvatar;
  const ProfileScreen({
    super.key,
    required this.appState,
    this.pickAvatar = pickAvatarFromGallery,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  Uint8List? _avatar;
  int? _shownVersion;
  double? _progress; // share uploaded while sending a new photo
  String? _avatarError;
  String _version = '';

  @override
  void initState() {
    super.initState();
    widget.appState.addListener(_avatarChanged);
    _loadAvatar();
    PackageInfo.fromPlatform()
        .then((info) {
          if (mounted) setState(() => _version = info.version);
        })
        .catchError((Object _) {});
  }

  /// Asks first, then always ends on the sign-in screen: [AppState.signOut] clears this
  /// phone even when the server cannot be reached.
  Future<void> _logOut() async {
    final router = GoRouter.of(context);
    final confirmed = await confirmSheet(
      context,
      title: 'Log out of LendWise?',
      body: "You'll sign in again with your phone number and PIN.",
      confirm: 'Log out',
      cancel: 'Cancel',
      destructive: true,
    );
    if (!confirmed) return;
    try {
      await widget.appState.signOut();
    } finally {
      router.go('/auth/login');
    }
  }

  @override
  void dispose() {
    widget.appState.removeListener(_avatarChanged);
    super.dispose();
  }

  /// Fetch again when `Me.avatar_version` changes (a new photo from another phone).
  void _avatarChanged() {
    if (_progress == null && widget.appState.avatarVersion != _shownVersion) {
      _loadAvatar();
    }
  }

  Future<void> _loadAvatar() async {
    final wanted = widget.appState.avatarVersion;
    _shownVersion = wanted;
    try {
      final bytes = await widget.appState.loadAvatar();
      if (mounted) setState(() => _avatar = bytes);
    } catch (error) {
      debugPrint('Profile photo not loaded: $error');
    }
  }

  /// The photo is kept on the server, so it follows the borrower to a new phone (ADR 0021).
  Future<void> _pickAvatar() async {
    final bytes = await widget.pickAvatar();
    if (bytes == null || !mounted) return;
    setState(() {
      _progress = 0;
      _avatarError = null;
    });
    try {
      final stored = await widget.appState.uploadAvatar(
        bytes,
        onProgress: (sent) {
          if (mounted) setState(() => _progress = sent);
        },
      );
      _shownVersion = widget.appState.avatarVersion;
      if (mounted) setState(() => _avatar = stored);
    } on ApiException catch (error) {
      if (mounted) setState(() => _avatarError = error.message);
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              _avatarError = 'The photo could not be saved. Please try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _progress = null);
    }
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
    final photo = _avatar;
    final progress = _progress;
    final error = _avatarError;
    return Center(
      child: Column(
        children: [
          _avatarStack(photo, progress),
          if (progress != null) ...[
            const SizedBox(height: 8),
            Text(
              'Uploading photo ${(progress * 100).round()}%',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
          ],
          if (error != null) ...[
            const SizedBox(height: 8),
            Text(
              error,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFFB42318), fontSize: 14),
            ),
          ],
        ],
      ),
    );
  }

  Widget _avatarStack(Uint8List? photo, double? progress) {
    return SizedBox(
      width: 100,
      height: 100,
      child: Stack(
        children: [
          CircleAvatar(
            key: const ValueKey('profile-avatar'),
            radius: 50,
            backgroundColor: context.lw.surfaceRaised,
            backgroundImage: photo == null ? null : MemoryImage(photo),
            child: photo != null
                ? null
                : Icon(
                    LucideIcons400.userRound,
                    size: 58,
                    color: context.lw.text,
                  ),
          ),
          if (progress != null)
            Positioned.fill(
              child: CircularProgressIndicator(value: progress, strokeWidth: 4),
            ),
          Positioned(
            right: 0,
            bottom: 0,
            child: PressScale(
              child: Semantics(
                button: true,
                label: photo == null
                    ? 'Add a profile photo'
                    : 'Change profile photo',
                child: GestureDetector(
                  onTap: progress == null ? _pickAvatar : null,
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
    return Column(
      children: [
        const TabHeader(title: 'Profile'),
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
                _heading('Legal'),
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
                  _logOut,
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
    );
  }
}
