import 'dart:async';
import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/lendwise_ui.dart';

const _settle = Duration(milliseconds: 1400);
const _hold = Duration(milliseconds: 2600);

/// Front camera in an oval: guides the borrower, then takes one photo and returns it.
///
/// This is guided capture only. It does not detect a face; staff compare the photo with the ID.
class FaceCaptureScreen extends StatefulWidget {
  const FaceCaptureScreen({super.key});

  @override
  State<FaceCaptureScreen> createState() => _FaceCaptureScreenState();
}

class _FaceCaptureScreenState extends State<FaceCaptureScreen>
    with SingleTickerProviderStateMixin {
  late final _ring = AnimationController(vsync: this, duration: _hold);
  CameraController? _camera;
  Timer? _timer;
  bool _holding = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _ring.addStatusListener((status) {
      if (status == AnimationStatus.completed) _capture();
    });
    _start();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _ring.dispose();
    _camera?.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    try {
      final cameras = await availableCameras();
      final front = cameras.firstWhere(
        (camera) => camera.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );
      final controller = CameraController(
        front,
        ResolutionPreset.veryHigh,
        enableAudio: false,
      );
      await controller.initialize();
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() => _camera = controller);
      _timer = Timer(_settle, () {
        if (!mounted) return;
        setState(() => _holding = true);
        _ring.forward(from: 0);
      });
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'We could not open the camera. Allow camera access for LendWise, then try again.',
        );
      }
    }
  }

  Future<void> _capture() async {
    try {
      final photo = await _camera!.takePicture();
      if (mounted) Navigator.of(context).pop(photo);
    } catch (_) {
      if (mounted)
        setState(() => _error = 'That photo failed. Please try again.');
    }
  }

  Widget _preview(CameraController camera) {
    final size = camera.value.previewSize!;
    return FittedBox(
      fit: BoxFit.cover,
      child: SizedBox(
        width: size.height,
        height: size.width,
        child: CameraPreview(camera),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final camera = _camera;
    return Scaffold(
      backgroundColor: const Color(0xFF0E1216),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        leading: IconButton(
          tooltip: 'Back',
          icon: const Icon(LucideIcons300.arrowLeft, color: Colors.white),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Face verification',
          style: TextStyle(color: Colors.white, fontSize: 18),
        ),
      ),
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: 340,
              height: 410,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  SizedBox(
                    width: 280,
                    height: 330,
                    child: ClipOval(
                      child: camera == null
                          ? const ColoredBox(color: Colors.black26)
                          : _preview(camera),
                    ),
                  ),
                  Positioned.fill(
                    child: AnimatedBuilder(
                      animation: _ring,
                      builder: (context, _) => CustomPaint(
                        painter: _FramePainter(
                          _ring.value,
                          context.lw.brandMint,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 28),
              child: Text(
                _error ??
                    (_holding ? "Don't move, please" : 'Look straight ahead'),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            if (_holding && _error == null)
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Text(
                  'Taking your photo…',
                  style: TextStyle(color: Colors.white70, fontSize: 16),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _FramePainter extends CustomPainter {
  final double progress;
  final Color ring;
  const _FramePainter(this.progress, this.ring);

  @override
  void paint(Canvas canvas, Size size) {
    const arm = 50.0;
    final (w, h) = (size.width, size.height);
    final corners = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5;
    canvas
      ..drawPath(
        Path()
          ..moveTo(0, arm)
          ..lineTo(0, 0)
          ..lineTo(arm, 0),
        corners,
      )
      ..drawPath(
        Path()
          ..moveTo(w - arm, 0)
          ..lineTo(w, 0)
          ..lineTo(w, arm),
        corners,
      )
      ..drawPath(
        Path()
          ..moveTo(0, h - arm)
          ..lineTo(0, h)
          ..lineTo(arm, h),
        corners,
      )
      ..drawPath(
        Path()
          ..moveTo(w - arm, h)
          ..lineTo(w, h)
          ..lineTo(w, h - arm),
        corners,
      );
    final oval = Rect.fromCenter(
      center: size.center(Offset.zero),
      width: 300,
      height: 350,
    );
    canvas.drawOval(
      oval,
      Paint()
        ..color = Colors.white24
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
    if (progress > 0) {
      canvas.drawArc(
        oval,
        -math.pi / 2,
        2 * math.pi * progress,
        false,
        Paint()
          ..color = ring
          ..style = PaintingStyle.stroke
          ..strokeCap = StrokeCap.round
          ..strokeWidth = 6,
      );
    }
  }

  @override
  bool shouldRepaint(_FramePainter oldDelegate) =>
      oldDelegate.progress != progress;
}
