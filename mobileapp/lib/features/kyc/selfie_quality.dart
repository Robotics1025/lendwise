import 'dart:typed_data';

import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;

enum SelfieProblem { tooDark, blurry, noFace }

const _darkBelow = 45.0;
const _blurryBelow = 6.0;

/// A cheap check for photos nobody could review. It says nothing about whose face it is.
SelfieProblem? selfieProblem(Uint8List bytes) {
  final decoded = img.decodeImage(bytes);
  if (decoded == null) return null;
  final photo = img.copyResize(decoded, width: 200);
  final width = photo.width;
  final height = photo.height;
  final light = List<double>.generate(
    width * height,
    (index) => img
        .getLuminance(photo.getPixel(index % width, index ~/ width))
        .toDouble(),
  );
  final brightness = light.reduce((a, b) => a + b) / light.length;
  if (brightness < _darkBelow) return SelfieProblem.tooDark;
  final edges = <double>[];
  for (var y = 1; y < height - 1; y++) {
    for (var x = 1; x < width - 1; x++) {
      final at = y * width + x;
      edges.add(
        light[at - 1] +
            light[at + 1] +
            light[at - width] +
            light[at + width] -
            4 * light[at],
      );
    }
  }
  final mean = edges.reduce((a, b) => a + b) / edges.length;
  final variance =
      edges.map((e) => (e - mean) * (e - mean)).reduce((a, b) => a + b) /
      edges.length;
  return variance < _blurryBelow ? SelfieProblem.blurry : null;
}

/// Whether exactly one face can be found in a saved photo. True if the check itself fails,
/// so a detector problem never blocks a borrower.
Future<bool> photoShowsOneFace(String path) async {
  final detector = FaceDetector(options: FaceDetectorOptions());
  try {
    final faces = await detector.processImage(InputImage.fromFilePath(path));
    return faces.length == 1;
  } catch (_) {
    return true;
  } finally {
    await detector.close();
  }
}
