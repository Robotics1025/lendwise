import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// The purple ID card drawing used in tips and as the camera placeholder.
class IdCardArt extends StatelessWidget {
  const IdCardArt({
    super.key,
    required this.width,
    this.photo,
    this.header = false,
  });

  final double width;
  final ImageProvider? photo;
  final bool header;

  @override
  Widget build(BuildContext context) {
    final s = width / 220;
    return Container(
      width: width,
      height: 138 * s,
      decoration: BoxDecoration(
        color: const Color(0xFFF0E6F5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Stack(
        children: [
          Positioned(
            left: 15.4 * s,
            top: 34.5 * s,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(5),
              child: Image(
                image: photo ?? const AssetImage('assets/figma/k0_face.jpg'),
                width: 52.8 * s,
                height: 69 * s,
                fit: BoxFit.cover,
              ),
            ),
          ),
          for (final (i, w) in [105.6, 90.2, 74.8, 59.4].indexed)
            Positioned(
              left: 81.4 * s,
              top: (40.02 + 19.32 * i) * s,
              child: Container(
                width: w * s,
                height: 8.28 * s,
                decoration: BoxDecoration(
                  color: const Color(0xFF7832A1),
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// ID1 "How to take a good photo": swipeable tip cards.
class PhotoTipsScreen extends StatefulWidget {
  const PhotoTipsScreen({
    super.key,
    required this.onBack,
    required this.onHelp,
    required this.onReady,
  });

  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onReady;

  @override
  State<PhotoTipsScreen> createState() => _PhotoTipsScreenState();
}

class _PhotoTipsScreenState extends State<PhotoTipsScreen> {
  final _pages = PageController(viewportFraction: 300 / 390);
  int _page = 0;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final ink = context.c(0x101814);
    Widget animBadge() => Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: const Color(0xBF101814),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const LwSvg('tip_play', width: 11, height: 11),
          const SizedBox(width: 6),
          Text(
            'Animation',
            style: lwText(
              12,
              weight: FontWeight.w700,
              color: Colors.white,
              height: 1.35,
            ),
          ),
        ],
      ),
    );
    Widget cardWithGlare(double cardW, bool glare) {
      final gs = cardW / 220;
      return Stack(
        children: [
          IdCardArt(width: cardW),
          if (glare)
            Positioned(
              left: 92.4 * gs,
              top: 13.8 * gs,
              child: ImageFiltered(
                imageFilter: ImageFilter.blur(sigmaX: 7, sigmaY: 7),
                child: Container(
                  width: 99 * gs,
                  height: 75.9 * gs,
                  decoration: const BoxDecoration(
                    color: Color(0xEBFFFFFF),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
            ),
        ],
      );
    }
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final tipHeight = 380.0 + ((textScale - 1.0).clamp(0.0, 1.0) * 80.0);
    Widget tip({
      required Color bg,
      required Color badge,
      required String badgeIcon,
      required String title,
      required String body,
      bool animation = false,
      bool glare = false,
    }) => Container(
      margin: const EdgeInsets.symmetric(horizontal: 7.5, vertical: 10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(28),
      ),
      child: LayoutBuilder(
        builder: (context, box) {
          final isBaseFrame =
              box.maxWidth >= 284.5 &&
              box.maxWidth <= 290.0 &&
              box.maxHeight >= 355 &&
              textScale <= 1.0;
          if (!isBaseFrame) {
            final cardW = (box.maxWidth - 40).clamp(140.0, 220.0);
            return SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
              child: Column(
                children: [
                  if (animation) ...[
                    Align(
                      alignment: Alignment.centerLeft,
                      child: animBadge(),
                    ),
                    const SizedBox(height: 12),
                  ] else
                    const SizedBox(height: 34),
                  cardWithGlare(cardW, glare),
                  const SizedBox(height: 18),
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(color: badge, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: LwSvg(badgeIcon, width: 22, height: 22),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    title,
                    textAlign: TextAlign.center,
                    style: lwText(
                      20,
                      weight: FontWeight.w700,
                      color: const Color(0xFF101814),
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    body,
                    textAlign: TextAlign.center,
                    style: lwText(
                      14,
                      color: const Color(0xFF7832A1),
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            );
          }
          return Stack(
            children: [
              Positioned(
                left: 40,
                top: 50,
                child: cardWithGlare(220, glare),
              ),
              if (animation)
                Positioned(
                  left: 16,
                  top: 16,
                  child: animBadge(),
                ),
              Positioned(
                left: 128,
                top: 206,
                child: Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: badge, shape: BoxShape.circle),
                  alignment: Alignment.center,
                  child: LwSvg(badgeIcon, width: 22, height: 22),
                ),
              ),
              Positioned(
                left: 20,
                right: 20,
                top: 264,
                child: Column(
                  children: [
                    Text(
                      title,
                      textAlign: TextAlign.center,
                      style: lwText(
                        20,
                        weight: FontWeight.w700,
                        color: const Color(0xFF101814),
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      body,
                      textAlign: TextAlign.center,
                      style: lwText(
                        14,
                        color: const Color(0xFF7832A1),
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );

    final tips = [
      tip(
        bg: const Color(0xFFF0E6F5),
        badge: const Color(0xFF7832A1),
        badgeIcon: 'tip_check',
        title: 'Whole card, flat',
        body: 'All four corners inside the frame, card on a plain table.',
        animation: true,
      ),
      tip(
        bg: const Color(0xFFFDECEC),
        badge: const Color(0xFFE5484D),
        badgeIcon: 'tip_x',
        title: 'No glare',
        body: 'Tilt the card a little if light reflects on it.',
        glare: true,
      ),
    ];

    return LwFlowScaffold(
      onBack: widget.onBack,
      onHelp: widget.onHelp,
      helpColor: purple,
      bottom: LwButton(
        label: 'I am ready',
        height: 58,
        fontSize: 17,
        onPressed: widget.onReady,
      ),
      body: Column(
        children: [
          Text(
            'How to take a good photo',
            textAlign: TextAlign.center,
            style: lwText(
              26,
              weight: FontWeight.w700,
              color: ink,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            'Swipe to see each tip',
            style: lwText(
              14,
              weight: FontWeight.w500,
              color: purple,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 7),
          SizedBox(
            height: tipHeight,
            child: OverflowBox(
              maxWidth: math.min(MediaQuery.sizeOf(context).width, 520),
              child: PageView(
                controller: _pages,
                padEnds: true,
                onPageChanged: (p) => setState(() => _page = p),
                children: tips,
              ),
            ),
          ),
          const SizedBox(height: 20),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < tips.length; i++) ...[
                if (i > 0) const SizedBox(width: 8),
                AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  width: i == _page ? 22 : 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: i == _page
                        ? const Color(0xFF7832A1)
                        : context.c(0xD5DCD8),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// K1 "Front of National ID" and K2 "Back of National ID": dark camera
/// screen with the six-step progress, the viewfinder and shutter controls.
class IdCaptureScreen extends StatefulWidget {
  const IdCaptureScreen({
    super.key,
    required this.title,
    required this.step,
    required this.prompt,
    required this.onBack,
    required this.onCaptured,
    this.useCamera = true,
  });

  final String title;
  final int step;
  final String prompt;
  final VoidCallback onBack;
  final ValueChanged<XFile> onCaptured;
  final bool useCamera;

  @override
  State<IdCaptureScreen> createState() => _IdCaptureScreenState();
}

class _IdCaptureScreenState extends State<IdCaptureScreen> {
  CameraController? _camera;
  bool _flash = false;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.useCamera) _openCamera();
  }

  Future<void> _openCamera() async {
    try {
      final cams = await availableCameras();
      final back = cams.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.back,
        orElse: () => cams.first,
      );
      final ctrl = CameraController(
        back,
        ResolutionPreset.high,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );
      await ctrl.initialize();
      await ctrl.setFlashMode(FlashMode.off);
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      setState(() => _camera = ctrl);
    } catch (_) {
      // No camera or permission refused: the upload button still works.
    }
  }

  @override
  void dispose() {
    _camera?.dispose();
    super.dispose();
  }

  Future<void> _shoot() async {
    final cam = _camera;
    if (cam == null || _busy) return _upload();
    setState(() => _busy = true);
    HapticFeedback.mediumImpact();
    try {
      final file = await cam.takePicture();
      widget.onCaptured(file);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _upload() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery);
    if (file != null) widget.onCaptured(file);
  }

  Future<void> _toggleFlash() async {
    final cam = _camera;
    if (cam == null) return;
    _flash = !_flash;
    await cam.setFlashMode(_flash ? FlashMode.torch : FlashMode.off);
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final bg = context.c(0x0E1411);
    Widget chip(String text) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const LwSvg('cam_tick', width: 14, height: 14),
          const SizedBox(width: 6),
          Text(
            text,
            style: lwText(
              13,
              weight: FontWeight.w500,
              color: Colors.white,
              height: 1.3,
            ),
          ),
        ],
      ),
    );
    Widget corner(double turns) => RotatedBox(
      quarterTurns: turns.toInt(),
      child: const LwSvg('cam_corner', width: 26, height: 26),
    );
    final cam = _camera;
    final live = cam != null && cam.value.isInitialized;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: bg,
        body: LayoutBuilder(
          builder: (context, box) {
            final pad = MediaQuery.paddingOf(context);
            final textScale = MediaQuery.textScalerOf(context).scale(1);
            final compact = box.maxWidth < 360 || box.maxHeight < 680;
            final headerPad = compact ? 16.0 : 24.0;
            final controlsBottom = pad.bottom + (compact ? 16.0 : 34.0);
            final controlsPad = compact ? 24.0 : 50.0;
            // An ID card is 85.6 x 54 mm; the frame keeps that shape.
            var frameW = (box.maxWidth - 40).clamp(220.0, 420.0);
            var frameH = frameW / 1.586;
            final headerEst = pad.top + 8 + (compact || textScale > 1.15 ? 168.0 : 140.0);
            final chipsEst = textScale > 1.15 ? 96.0 : 80.0;
            final controlsEst = controlsBottom + 76 + 16 + chipsEst;
            final availH = box.maxHeight - headerEst - controlsEst;
            if (availH > 0 && frameH > availH) {
              frameH = availH.clamp(130.0, frameH);
              frameW = frameH * 1.586;
            }
            final idealTop =
                pad.top + (box.maxHeight - pad.top - pad.bottom) * 0.42 - frameH / 2;
            final maxTop = math.max(headerEst, box.maxHeight - controlsEst - frameH);
            final frameTop = idealTop.clamp(headerEst, maxTop);
            final frameLeft = (box.maxWidth - frameW) / 2;
            final frame = Rect.fromLTWH(frameLeft, frameTop, frameW, frameH);
            return Stack(
              children: [
                // The whole screen is the camera.
                Positioned.fill(
                  child: live
                      ? FittedBox(
                          fit: BoxFit.cover,
                          child: SizedBox(
                            width: cam.value.previewSize!.height,
                            height: cam.value.previewSize!.width,
                            child: CameraPreview(cam),
                          ),
                        )
                      : ColoredBox(color: bg),
                ),
                // Dim everything except the card frame.
                Positioned.fill(
                  child: CustomPaint(painter: _FrameShade(frame, live ? 0.62 : 0)),
                ),
                if (!live)
                  Positioned.fromRect(
                    rect: frame,
                    child: const Center(child: _CardPlaceholder()),
                  ),
                Positioned(left: frame.left, top: frame.top, child: corner(0)),
                Positioned(right: box.maxWidth - frame.right, top: frame.top, child: corner(1)),
                Positioned(
                  right: box.maxWidth - frame.right,
                  top: frame.bottom - 26,
                  child: corner(2),
                ),
                Positioned(left: frame.left, top: frame.bottom - 26, child: corner(3)),
                // Header: back, title, step, progress, prompt.
                Positioned(
                  left: headerPad,
                  right: headerPad,
                  top: pad.top + 8,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          LwPressable(
                            onTap: widget.onBack,
                            child: Container(
                              width: 44,
                              height: 44,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.14),
                                shape: BoxShape.circle,
                              ),
                              alignment: Alignment.center,
                              child: const LwSvg('cam_back', width: 22, height: 22),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              widget.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: lwText(16,
                                  weight: FontWeight.w600, color: Colors.white, height: 1.3),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            '${widget.step} of 5',
                            style: lwText(14,
                                weight: FontWeight.w500,
                                color: const Color(0xFFF0E6F5),
                                height: 1.3),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          for (var i = 0; i < 6; i++) ...[
                            if (i > 0) const SizedBox(width: 5),
                            Expanded(
                              child: Container(
                                height: 5,
                                decoration: BoxDecoration(
                                  color: i < widget.step
                                      ? const Color(0xFF7832A1)
                                      : Colors.white.withValues(alpha: 0.25),
                                  borderRadius: BorderRadius.circular(3),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 14),
                      Text(
                        widget.prompt,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: lwText(20,
                            weight: FontWeight.w700, color: Colors.white, height: 1.3),
                      ),
                    ],
                  ),
                ),
                // Tips under the frame.
                Positioned(
                  left: box.maxWidth >= 520 ? frame.left : headerPad,
                  right: box.maxWidth >= 520 ? box.maxWidth - frame.right : headerPad,
                  top: frame.bottom + 16,
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      chip('Good lighting'),
                      chip('Clean background'),
                      chip('No glare'),
                    ],
                  ),
                ),
                // Upload, shutter, flash.
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: controlsBottom,
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 420),
                      child: Padding(
                        padding: EdgeInsets.symmetric(horizontal: controlsPad),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            _CamAction(icon: 'cam_upload', label: 'Upload', onTap: _upload),
                            Semantics(
                              button: true,
                              label: 'Take photo',
                              child: LwPressable(
                                onTap: _shoot,
                                child: _busy
                                    ? const SizedBox(
                                        width: 76,
                                        height: 76,
                                        child: Center(child: LwDots(color: Colors.white)),
                                      )
                                    : const LwSvg('cam_shutter', width: 76, height: 76),
                              ),
                            ),
                            _CamAction(
                              icon: 'cam_flash',
                              label: 'Flash',
                              onTap: _toggleFlash,
                              on: _flash,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// Darkens the camera view outside the card frame.
class _FrameShade extends CustomPainter {
  _FrameShade(this.frame, this.opacity);

  final Rect frame;
  final double opacity;

  @override
  void paint(Canvas canvas, Size size) {
    if (opacity == 0) return;
    final outside = Path()..addRect(Offset.zero & size);
    final hole = Path()..addRRect(RRect.fromRectAndRadius(frame, const Radius.circular(16)));
    canvas.drawPath(
      Path.combine(PathOperation.difference, outside, hole),
      Paint()..color = Colors.black.withValues(alpha: opacity),
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(frame, const Radius.circular(16)),
      Paint()
        ..color = Colors.white.withValues(alpha: 0.35)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
  }

  @override
  bool shouldRepaint(_FrameShade old) => old.frame != frame || old.opacity != opacity;
}

class _CardPlaceholder extends StatelessWidget {
  const _CardPlaceholder();

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    child: Container(
      width: 300,
      height: 186,
      decoration: BoxDecoration(
        color: const Color(0xFFF0E6F5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Stack(
        children: [
          Positioned(
            left: 14,
            right: 14,
            top: 12,
            child: Text(
              'REPUBLIC OF UGANDA · NATIONAL ID CARD',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: lwText(
                12,
                weight: FontWeight.w700,
                color: const Color(0xFF7832A1),
                height: 1.3,
              ),
            ),
          ),
          Positioned(
            left: 14,
            top: 40,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: Image.asset(
                'assets/figma/k0_face.jpg',
                width: 68,
                height: 86,
                fit: BoxFit.cover,
              ),
            ),
          ),
          for (final (i, w) in [170.0, 156.0, 142.0, 128.0, 114.0].indexed)
            Positioned(
              left: 96,
              top: 46 + 18.0 * i,
              child: Container(
                width: w,
                height: 8,
                decoration: BoxDecoration(
                  color: const Color(0xFF7832A1),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

class _CamAction extends StatelessWidget {
  const _CamAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.on = false,
  });

  final String icon;
  final String label;
  final VoidCallback onTap;
  final bool on;

  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTap: onTap,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        LwSvg(icon, width: 26, height: 26, color: on ? LwColors.yellow : null),
        const SizedBox(height: 4),
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: lwText(
            12,
            weight: FontWeight.w500,
            color: Colors.white,
            height: 1.3,
          ),
        ),
      ],
    ),
  );
}

/// ID2 "Is the photo clear?" with the photo just taken.
class PhotoReviewScreen extends StatelessWidget {
  const PhotoReviewScreen({
    super.key,
    required this.photo,
    required this.onBack,
    required this.onHelp,
    required this.onUse,
    required this.onRetake,
  });

  final File? photo;
  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onUse;
  final VoidCallback onRetake;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    Widget check(String t) => Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          LwSvg(
            'check_18',
            width: 18,
            height: 18,
            color: context.isDark ? const Color(0xFFDCB0F4) : null,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              t,
              style: lwText(
                15,
                weight: FontWeight.w500,
                color: c.inkStrong,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
    return _ReviewScaffold(
      onBack: onBack,
      onHelp: onHelp,
      buttons: [
        LwButton(
          label: 'Use this photo',
          height: 58,
          fontSize: 17,
          onPressed: onUse,
        ),
        const SizedBox(height: 12),
        _OutlinedYellow(label: 'Retake', onTap: onRetake),
      ],
      children: [
        Text(
          'Is the photo clear?',
          textAlign: TextAlign.center,
          style: lwText(
            26,
            weight: FontWeight.w700,
            color: c.inkStrong,
            height: 1.35,
          ),
        ),
        const SizedBox(height: 10),
        Text(
          'Check that all the text on the card can be read and nothing is cut off.',
          textAlign: TextAlign.center,
          style: lwText(
            16,
            color: context.isDark ? c.inkSoft : LwColors.offlineGrey,
            height: 1.35,
          ),
        ),
        const SizedBox(height: 22),
        _PhotoBox(photo: photo, width: 330, height: 208),
        const SizedBox(height: 26),
        Padding(
          padding: const EdgeInsets.only(left: 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              check('All 4 corners visible'),
              check('Text is sharp'),
              check('No glare on the photo'),
            ],
          ),
        ),
      ],
    );
  }
}

/// ID3 "Photo is blurry".
class PhotoBlurryScreen extends StatelessWidget {
  const PhotoBlurryScreen({
    super.key,
    required this.photo,
    required this.onBack,
    required this.onHelp,
    required this.onRetake,
  });

  final File? photo;
  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onRetake;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return _ReviewScaffold(
      onBack: onBack,
      onHelp: onHelp,
      buttons: [
        LwButton(
          label: 'Take it again',
          height: 58,
          fontSize: 17,
          onPressed: onRetake,
        ),
      ],
      children: [
        const SizedBox(height: 44),
        ImageFiltered(
          imageFilter: ImageFilter.blur(sigmaX: 1.75, sigmaY: 1.75),
          child: _PhotoBox(photo: photo, width: 300, height: 190),
        ),
        const SizedBox(height: 24),
        Container(
          width: 44,
          height: 44,
          decoration: const BoxDecoration(
            color: Color(0xFFEF4444),
            shape: BoxShape.circle,
          ),
          alignment: Alignment.center,
          child: const LwSvg('x_white_22', width: 22, height: 22),
        ),
        const SizedBox(height: 18),
        Text(
          'Photo is blurry',
          textAlign: TextAlign.center,
          style: lwText(
            26,
            weight: FontWeight.w700,
            color: c.inkStrong,
            height: 1.35,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          'This photo is blurry. Hold the phone steady and take it again.',
          textAlign: TextAlign.center,
          style: lwText(
            16,
            color: context.isDark ? c.inkSoft : LwColors.offlineGrey,
            height: 1.35,
          ),
        ),
      ],
    );
  }
}

class _PhotoBox extends StatelessWidget {
  const _PhotoBox({
    required this.photo,
    required this.width,
    required this.height,
  });

  final File? photo;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final w = box.maxWidth.isFinite ? math.min(width, box.maxWidth) : width;
      final h = w * (height / width);
      return ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: SizedBox(
          width: w,
          height: h,
          child: photo == null
              ? Container(
                  color: const Color(0xFFF0E6F5),
                  alignment: Alignment.center,
                  child: IdCardArt(width: w * 0.88),
                )
              : Image.file(photo!, fit: BoxFit.cover),
        ),
      );
    },
  );
}

class _OutlinedYellow extends StatelessWidget {
  const _OutlinedYellow({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => LwPressable(
    onTap: onTap,
    child: Container(
      constraints: const BoxConstraints(minHeight: 58),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: LwColors.yellow,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFF7832A1), width: 1.5),
      ),
      alignment: Alignment.center,
      child: Text(
        label,
        textAlign: TextAlign.center,
        style: lwText(
          17,
          weight: FontWeight.w700,
          color: LwColors.darkInkOnYellow,
          height: 1.35,
        ),
      ),
    ),
  );
}

/// White page with the 26 px back arrow and "Help" in one 52 px header row.
class _ReviewScaffold extends StatelessWidget {
  const _ReviewScaffold({
    required this.onBack,
    required this.onHelp,
    required this.children,
    required this.buttons,
  });

  final VoidCallback onBack;
  final VoidCallback onHelp;
  final List<Widget> children;
  final List<Widget> buttons;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: context.isDark ? c.page : Colors.white,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 52,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 13),
                child: Row(
                  children: [
                    LwBackSmall(onTap: onBack),
                    const Spacer(),
                    GestureDetector(
                      onTap: onHelp,
                      child: Padding(
                        padding: const EdgeInsets.only(right: 11),
                        child: Text(
                          'Help',
                          style: lwText(
                            17,
                            weight: FontWeight.w700,
                            color: context.isDark
                                ? const Color(0xFFDCB0F4)
                                : const Color(0xFF7832A1),
                            height: 1.35,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(30, 10, 30, 0),
                child: Column(children: children),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 12, 24, 18),
              child: Column(mainAxisSize: MainAxisSize.min, children: buttons),
            ),
          ],
        ),
      ),
    );
  }
}
