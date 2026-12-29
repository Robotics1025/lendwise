import 'dart:io';
import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

enum _Phase { intro, closer, steady, tooDark, done }

/// SF1–SF5: selfie guidance, live front camera, automatic capture and the
/// result. [onDone] receives the accepted selfie file.
class SelfieScreen extends StatefulWidget {
  const SelfieScreen({
    super.key,
    required this.onBack,
    required this.onHelp,
    required this.onDone,
  });

  final VoidCallback onBack;
  final VoidCallback onHelp;
  final ValueChanged<File> onDone;

  @override
  State<SelfieScreen> createState() => _SelfieScreenState();
}

class _SelfieScreenState extends State<SelfieScreen>
    with SingleTickerProviderStateMixin {
  _Phase _phase = _Phase.intro;
  CameraController? _camera;
  File? _photo;
  late final _hold = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  );
  final _faces = FaceDetector(
    options: FaceDetectorOptions(performanceMode: FaceDetectorMode.accurate),
  );

  @override
  void dispose() {
    _hold.dispose();
    _camera?.dispose();
    _faces.close();
    super.dispose();
  }

  Future<void> _openCamera() async {
    try {
      final cams = await availableCameras();
      final front = cams.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cams.first,
      );
      final ctrl = CameraController(
        front,
        ResolutionPreset.high,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );
      await ctrl.initialize();
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      setState(() {
        _camera = ctrl;
        _phase = _Phase.steady;
      });
      await _hold.forward(from: 0);
      await _capture();
    } catch (_) {
      if (mounted) setState(() => _phase = _Phase.intro);
    }
  }

  Future<void> _capture() async {
    final cam = _camera;
    if (cam == null || !mounted) return;
    HapticFeedback.mediumImpact();
    final shot = await cam.takePicture();
    final file = File(shot.path);
    final faces = await _faces.processImage(InputImage.fromFilePath(shot.path));
    final bytes = await file.readAsBytes();
    final dark = _looksDark(bytes);
    if (!mounted) return;
    if (dark) {
      setState(() {
        _photo = file;
        _phase = _Phase.tooDark;
      });
      await _camera?.dispose();
      _camera = null;
      return;
    }
    final size = cam.value.previewSize;
    final big =
        faces.length == 1 &&
        size != null &&
        faces.first.boundingBox.width >
            math.min(size.width, size.height) * 0.28;
    if (!big) {
      setState(() => _phase = _Phase.closer);
      await Future<void>.delayed(const Duration(milliseconds: 1600));
      if (!mounted) return;
      setState(() => _phase = _Phase.steady);
      await _hold.forward(from: 0);
      return _capture();
    }
    setState(() {
      _photo = file;
      _phase = _Phase.done;
    });
    await _camera?.dispose();
    _camera = null;
  }

  /// Average brightness of a sample of the JPEG's bytes: a cheap, decoder-free
  /// guard against very dark photos.
  bool _looksDark(List<int> jpeg) {
    if (jpeg.length < 4000) return true;
    var sum = 0;
    var n = 0;
    for (var i = jpeg.length ~/ 3; i < jpeg.length - 2; i += 97) {
      sum += jpeg[i];
      n++;
    }
    return n > 0 && sum / n < 40;
  }

  @override
  Widget build(BuildContext context) {
    final light = _phase == _Phase.tooDark || _phase == _Phase.done;
    final c = context.lw;
    final bg = switch (_phase) {
      _Phase.tooDark => context.isDark ? c.page : Colors.white,
      _Phase.done => c.page,
      _ => const Color(0xFF0C110E),
    };
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: light && !context.isDark
          ? SystemUiOverlayStyle.dark
          : SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: bg,
        body: SafeArea(
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 220),
            child: KeyedSubtree(
              key: ValueKey(_phase),
              child: Column(
                children: [
                  _header(light),
                  Expanded(child: _body()),
                  if (_phase == _Phase.intro ||
                      _phase == _Phase.tooDark ||
                      _phase == _Phase.done)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(24, 12, 24, 22),
                      child: LwButton(
                        height: 58,
                        fontSize: 17,
                        label: switch (_phase) {
                          _Phase.intro => 'Open front camera',
                          _Phase.tooDark => 'Try again',
                          _ => 'Continue',
                        },
                        onPressed: switch (_phase) {
                          _Phase.intro => _openCamera,
                          _Phase.tooDark => () => setState(
                            () => _phase = _Phase.intro,
                          ),
                          _ => () => widget.onDone(_photo!),
                        },
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _header(bool light) {
    final ink = light ? context.lw.inkStrong : Colors.white;
    final help = light
        ? (context.isDark ? const Color(0xFFDCB0F4) : const Color(0xFF7832A1))
        : const Color(0xFFF0E6F5);
    return SizedBox(
      height: 52,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 13),
        child: Row(
          children: [
            Semantics(
              button: true,
              label: 'Back',
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: widget.onBack,
                child: SizedBox(
                  width: 48,
                  height: 48,
                  child: Center(
                    child: LwSvg('back_26', width: 26, height: 26, color: ink),
                  ),
                ),
              ),
            ),
            const Spacer(),
            GestureDetector(
              onTap: widget.onHelp,
              child: Padding(
                padding: const EdgeInsets.only(right: 11),
                child: Text(
                  'Help',
                  style: lwText(
                    17,
                    weight: FontWeight.w700,
                    color: help,
                    height: 1.35,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _body() {
    const lilac = Color(0xFFF0E6F5);
    final c = context.lw;
    Widget tick(String t) => Padding(
      padding: const EdgeInsets.only(bottom: 11),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const LwSvg('selfie_tick', width: 16, height: 16),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              t,
              style: lwText(
                14,
                weight: FontWeight.w500,
                color: Colors.white,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final maxH = box.maxHeight;
        final maxOvalW = (box.maxWidth - 48).clamp(132.0, 250.0);
        final rawOvalH = (maxH >= 580 ? 320.0 : maxH * 0.50).clamp(170.0, 320.0);
        final ovalH = math.min(rawOvalH, maxOvalW * 320 / 250);
        final ovalW = ovalH * 250 / 320;
        final ringW = ovalW + 18;
        final ringH = ovalH + 18;
        final topPad = maxH < 580 ? 16.0 : 44.0;
        switch (_phase) {
          case _Phase.intro:
            return SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: SizedBox(
                width: double.infinity,
                child: Column(
                  children: [
                    const SizedBox(height: 6),
                    Text(
                      'Take a selfie',
                      textAlign: TextAlign.center,
                      style: lwText(
                        24,
                        weight: FontWeight.w700,
                        color: Colors.white,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 6),
                    _Oval(
                      width: ovalW,
                      height: ovalH,
                      dashed: true,
                      child: null,
                    ),
                    const SizedBox(height: 20),
                    Text(
                      'Put your face in the oval',
                      textAlign: TextAlign.center,
                      style: lwText(
                        16,
                        weight: FontWeight.w500,
                        color: lilac,
                        height: 1.35,
                      ),
                    ),
                    SizedBox(height: maxH < 560 ? 18 : 28),
                    tick('Good lighting'),
                    tick('Phone at eye level'),
                    tick('Nothing covering your face'),
                  ],
                ),
              ),
            );
          case _Phase.closer:
          case _Phase.steady:
            final cam = _camera;
            final preview = cam != null && cam.value.isInitialized
                ? FittedBox(
                    fit: BoxFit.cover,
                    child: SizedBox(
                      width: cam.value.previewSize!.height,
                      height: cam.value.previewSize!.width,
                      child: CameraPreview(cam),
                    ),
                  )
                : null;
            final closer = _phase == _Phase.closer;
            return SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: SizedBox(
                width: double.infinity,
                child: Column(
                  children: [
                    SizedBox(height: topPad),
                    SizedBox(
                      width: ringW,
                      height: ringH,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          _Oval(
                            width: ovalW,
                            height: ovalH,
                            border: closer ? const Color(0xFFF59E0B) : null,
                            child: preview,
                          ),
                          if (!closer)
                            AnimatedBuilder(
                              animation: _hold,
                              builder: (_, _) => CustomPaint(
                                size: Size(ringW, ringH),
                                painter: _RingPainter(_hold.value),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: closer ? const Color(0xFFF59E0B) : lilac,
                        borderRadius: BorderRadius.circular(22),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (!closer) ...[
                            const LwSvg(
                              'selfie_status_icon',
                              width: 16,
                              height: 16,
                            ),
                            const SizedBox(width: 8),
                          ],
                          Flexible(
                            child: Text(
                              closer ? 'Move closer' : 'Look straight ahead',
                              textAlign: TextAlign.center,
                              style: lwText(
                                15,
                                weight: FontWeight.w700,
                                color: closer
                                    ? const Color(0xFF2A1A00)
                                    : const Color(0xFF7832A1),
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 11),
                    Text(
                      closer
                          ? 'Your face is too small in the oval.'
                          : 'Hold steady until the photo is taken.',
                      textAlign: TextAlign.center,
                      style: lwText(15, color: lilac, height: 1.35),
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
            );
          case _Phase.tooDark:
          case _Phase.done:
            final done = _phase == _Phase.done;
            final photoH = (maxH < 520 ? maxH * 0.45 : 256.0).clamp(
              160.0,
              256.0,
            );
            final photoW = photoH * 200 / 256;
            return SingleChildScrollView(
              child: SizedBox(
                width: double.infinity,
                child: Column(
                  children: [
                    SizedBox(height: topPad),
                    SizedBox(
                      width: photoW,
                      height: photoH + 26,
                      child: Stack(
                        alignment: Alignment.topCenter,
                        children: [
                          Container(
                            width: photoW,
                            height: photoH,
                            decoration: BoxDecoration(
                              shape: BoxShape.rectangle,
                              borderRadius: BorderRadius.all(
                                Radius.elliptical(photoW / 2, photoH / 2),
                              ),
                              border: Border.all(
                                color: done
                                    ? const Color(0xFF7832A1)
                                    : const Color(0xFFEF4444),
                                width: 4,
                              ),
                              image: _photo == null
                                  ? null
                                  : DecorationImage(
                                      image: FileImage(_photo!),
                                      fit: BoxFit.cover,
                                      colorFilter: done
                                          ? null
                                          : const ColorFilter.mode(
                                              Color(0x99000000),
                                              BlendMode.darken,
                                            ),
                                    ),
                            ),
                          ),
                          Positioned(
                            top: photoH - 26,
                            child: Container(
                              width: 52,
                              height: 52,
                              decoration: BoxDecoration(
                                color: done
                                    ? const Color(0xFF7832A1)
                                    : const Color(0xFFEF4444),
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: Colors.white,
                                  width: 4,
                                ),
                              ),
                              alignment: Alignment.center,
                              child: LwSvg(
                                done ? 'check_white_26' : 'x_white_22',
                                width: done ? 26 : 22,
                                height: done ? 26 : 22,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Text(
                        done ? 'Selfie looks good' : 'Too dark',
                        textAlign: TextAlign.center,
                        style: lwText(
                          26,
                          weight: FontWeight.w700,
                          color: c.inkStrong,
                          height: 1.35,
                        ),
                      ),
                    ),
                    const SizedBox(height: 5),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 30),
                      child: Text(
                        done
                            ? 'Clear face, good light. You can continue.'
                            : 'This photo is too dark to read. Make sure your face is well lit, then take it again.',
                        textAlign: TextAlign.center,
                        style: lwText(
                          16,
                          color: context.isDark
                              ? c.inkSoft
                              : LwColors.offlineGrey,
                          height: 1.35,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            );
        }
      },
    );
  }
}

/// The 250 × 320 face oval. Dashed white outline on the intro screen.
class _Oval extends StatelessWidget {
  const _Oval({
    required this.child,
    this.dashed = false,
    this.border,
    this.width = 250,
    this.height = 320,
  });

  final Widget? child;
  final bool dashed;
  final Color? border;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height: height,
    child: CustomPaint(
      foregroundPainter: _OvalBorder(dashed: dashed, color: border),
      child: ClipOval(
        child: Container(color: const Color(0xFF1C2420), child: child),
      ),
    ),
  );
}

class _OvalBorder extends CustomPainter {
  _OvalBorder({required this.dashed, required this.color});

  final bool dashed;
  final Color? color;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = (Offset.zero & size).deflate(2);
    if (dashed) {
      final white = Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4;
      final dark = Paint()
        ..color = const Color(0xFF1C2420)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4;
      canvas.drawOval(rect, white);
      final metric = (Path()..addOval(rect)).computeMetrics().first;
      for (var d = 0.0; d < metric.length; d += 22) {
        canvas.drawPath(metric.extractPath(d, d + 11), dark);
      }
    } else if (color != null) {
      canvas.drawOval(
        rect,
        Paint()
          ..color = color!
          ..style = PaintingStyle.stroke
          ..strokeWidth = 4,
      );
    }
  }

  @override
  bool shouldRepaint(_OvalBorder old) =>
      old.dashed != dashed || old.color != color;
}

/// Purple ring that fills around the oval while the borrower holds steady.
class _RingPainter extends CustomPainter {
  _RingPainter(this.t);

  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = (Offset.zero & size).deflate(3);
    canvas.drawOval(
      rect,
      Paint()
        ..color = Colors.white.withValues(alpha: 0.2)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6,
    );
    canvas.drawArc(
      rect,
      -math.pi / 2,
      2 * math.pi * t,
      false,
      Paint()
        ..color = const Color(0xFF7832A1)
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeWidth = 6,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.t != t;
}
