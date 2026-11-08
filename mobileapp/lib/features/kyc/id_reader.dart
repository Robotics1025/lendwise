import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';

/// What could be read from a photo of a National ID. Anything may be missing.
class IdReading {
  final String? nin;
  final String? cardNumber;
  final String? surname;
  final String? givenName;
  final DateTime? birthDate;
  const IdReading({
    this.nin,
    this.cardNumber,
    this.surname,
    this.givenName,
    this.birthDate,
  });
}

final _nin = RegExp(r'C[MF][A-Z0-9]{12}');
final _card = RegExp(r'(?<![0-9])[0-9]{9}(?![0-9])');
final _date = RegExp(r'([0-9]{2})[.\-/ ]([0-9]{2})[.\-/ ]([0-9]{4})');

String? _after(List<String> lines, String label) {
  for (var index = 0; index < lines.length - 1; index++) {
    if (lines[index].contains(label)) return lines[index + 1].trim();
  }
  return null;
}

/// Pulls the card's fields out of recognised text, one line per text line.
IdReading parseIdText(String text) {
  final lines = text.toUpperCase().split('\n');
  final joined = lines.map((line) => line.replaceAll(' ', '')).join('\n');
  DateTime? birth;
  final dateLine = _after(lines, 'DATE OF BIRTH');
  final match = dateLine == null ? null : _date.firstMatch(dateLine);
  if (match != null) {
    final (day, month, year) = (
      int.parse(match[1]!),
      int.parse(match[2]!),
      int.parse(match[3]!),
    );
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      birth = DateTime(year, month, day);
    }
  }
  return IdReading(
    nin: _nin.firstMatch(joined)?[0],
    cardNumber: _card.firstMatch(joined)?[0],
    surname: _after(lines, 'SURNAME'),
    givenName: _after(lines, 'GIVEN NAME'),
    birthDate: birth,
  );
}

/// Reads an ID photo on the phone. Null if it can't be read; the borrower can always type.
Future<IdReading?> readIdPhoto(String path) async {
  final recognizer = TextRecognizer();
  try {
    final result = await recognizer.processImage(InputImage.fromFilePath(path));
    return parseIdText(result.text);
  } catch (_) {
    return null;
  } finally {
    await recognizer.close();
  }
}
