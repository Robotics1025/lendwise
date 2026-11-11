import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';

const _frameGap = Duration(milliseconds: 180);
const _hold = Duration(milliseconds: 2600);

/// What is wrong with the faces in a frame, or null when one face is centred and looking ahead.
String? faceProblem(
  List<Rect> faces, {
  required double width,
  required double height,
  double? turn,
}) {
  if (faces.isEmpty) return 'Put your face in the oval';
  if (faces.length > 1) return 'Only one person, please';
  final face = faces.single;
  if (face.width < width * 0.32) return 'Move closer';
  if (face.width > width * 0.92) return 'Move back a little';
  final centre = face.center;
  if ((centre.dx - width / 2).abs() > width * 0.2 ||
      (centre.dy - height / 2).abs() > height * 0.2) {
    return 'Put your face in the oval';
  }
  if (turn != null && turn.abs() > 15) return 'Look straight ahead';
  return null;
}

/// Front camera in an oval. The ring only fills while one face is centred and looking ahead,
/// then one photo is taken and returned.
///
/// This confirms a face is in frame on the phone. It is not liveness or identity matching.
class FaceCaptureScreen extends StatefulWidget {
  const FaceCaptureScreen({super.key});

  @override
  State<FaceCaptureScreen> createState() => _FaceCaptureScreenState();
}

class _FaceCaptureScreenState extends State<FaceCaptureScreen>
    with SingleTickerProviderStateMixin {
  late final _ring = AnimationController(vsync: this, duration: _hold);
  CameraController? _camera;
  final _detector = FaceDetector(
    options: FaceDetectorOptions(performanceMode: FaceDetectorMode.fast),
  );
  DateTime _lastFrame = DateTime.fromMillisecondsSinceEpoch(0);
  bool _processing = false;
  bool _capturing = false;
  String _hint = 'Look straight ahead';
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
    _detector.close();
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
        imageFormatGroup: Platform.isAndroid
            ? ImageFormatGroup.nv21
            : ImageFormatGroup.bgra8888,
      );
      await controller.initialize();
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() => _camera = controller);
      await controller.startImageStream(_onFrame);
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'We could not open the camera. Allow camera access for LendWise, then try again.',
        );
      }
    }
  }

  InputImage? _inputOf(CameraImage image) {
    final rotation = InputImageRotationValue.fromRawValue(
      _camera!.description.sensorOrientation,
    );
    final format = InputImageFormatValue.fromRawValue(image.format.raw as int);
    if (rotation == null || format == null || image.planes.length != 1) {
      return null;
    }
    final plane = image.planes.first;
    return InputImage.fromBytes(
      bytes: plane.bytes,
      metadata: InputImageMetadata(
        size: Size(image.width.toDouble(), image.height.toDouble()),
        rotation: rotation,
        format: format,
        bytesPerRow: plane.bytesPerRow,
      ),
    );
  }

  Future<void> _onFrame(CameraImage image) async {
    final now = DateTime.now();
    if (_processing || _capturing || now.difference(_lastFrame) < _frameGap) {
      return;
    }
    _processing = true;
    _lastFrame = now;
    try {
      final input = _inputOf(image);
      if (input == null) return;
      final faces = await _detector.processImage(input);
      final sideways = _camera!.description.sensorOrientation % 180 != 0;
      final problem = faceProblem(
        faces.map((face) => face.boundingBox).toList(),
        width: (sideways ? image.height : image.width).toDouble(),
        height: (sideways ? image.width : image.height).toDouble(),
        turn: faces.length == 1 ? faces.first.headEulerAngleY : null,
      );
      if (mounted) _update(problem);
    } catch (_) {
      // A frame that can't be read is skipped; the next one is tried.
    } finally {
      _processing = false;
    }
  }

  void _update(String? problem) {
    if (problem == null) {
      if (!_holding) {
        setState(() => _holding = true);
        _ring.forward(from: 0);
      }
    } else {
      _ring
        ..stop()
        ..value = 0;
      setState(() {
        _holding = false;
        _hint = problem;
      });
    }
  }

  Future<void> _capture() async {
    if (_capturing) return;
    _capturing = true;
    try {
      await _camera!.stopImageStream();
      final photo = await _camera!.takePicture();
      if (mounted) Navigator.of(context).pop(photo);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'That photo failed. Please try again.');
      }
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
          icon: const Icon(LucideIcons400.arrowLeft, color: Colors.white),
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
                _error ?? (_holding ? "Don't move, please" : _hint),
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
                  'Scanning your face…',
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
