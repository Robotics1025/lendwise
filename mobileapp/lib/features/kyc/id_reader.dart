import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';

/// What could be read from a photo of a National ID. Anything may be missing.
class IdReading {
  final String? nin;
  final String? cardNumber;
  final String? surname;
  final String? givenName;
  final DateTime? birthDate;

  /// True when the machine-readable zone was found and a check digit confirmed it.
  final bool machineRead;
  const IdReading({
    this.nin,
    this.cardNumber,
    this.surname,
    this.givenName,
    this.birthDate,
    this.machineRead = false,
  });
}

final _nin = RegExp(r'C[MF][A-Z0-9]{12}');
final _card = RegExp(r'(?<![0-9])[0-9]{9}(?![0-9])');
final _date = RegExp(r'([0-9]{2})[.\-/ ]([0-9]{2})[.\-/ ]([0-9]{4})');

const _digitLookalikes = {
  'O': '0',
  'Q': '0',
  'D': '0',
  'I': '1',
  'L': '1',
  'Z': '2',
  'S': '5',
  'G': '6',
  'B': '8',
};

/// Undoes the usual letter-for-digit misreads in a field that can only hold digits.
String _asDigits(String text) =>
    text.split('').map((c) => _digitLookalikes[c] ?? c).join();

/// The ICAO 9303 check digit: weights 7, 3, 1 over digits, letters (A=10) and fillers (<=0).
int mrzCheckDigit(String data) {
  const weights = [7, 3, 1];
  var sum = 0;
  for (var index = 0; index < data.length; index++) {
    final code = data.codeUnitAt(index);
    final value = code >= 48 && code <= 57
        ? code - 48
        : code >= 65 && code <= 90
        ? code - 55
        : 0;
    sum += value * weights[index % 3];
  }
  return sum % 10;
}

bool _checks(String field, String digit) =>
    RegExp(r'^[0-9]$').hasMatch(digit) &&
    mrzCheckDigit(field) == int.parse(digit);

/// Reads the three 30-character lines on the back of an ID card (ICAO 9303 TD1).
IdReading? parseMrz(List<String> rawLines) {
  final lines = rawLines
      .map(
        (line) => line
            .toUpperCase()
            .replaceAll(' ', '')
            .replaceAll(RegExp('[«‹]'), '<'),
      )
      .toList();
  final first = lines.indexWhere(
    (line) => RegExp(r'[I1]D<?UGA').hasMatch(line),
  );
  if (first < 0) return null;
  final start = RegExp(r'[I1]D<?UGA').firstMatch(lines[first])!.start;
  final top = lines[first].substring(start).padRight(30, '<');
  String? card;
  var confirmed = false;
  final number = _asDigits(top.substring(5, 14));
  if (RegExp(r'^[0-9]{9}$').hasMatch(number) &&
      _checks(number, _asDigits(top[14]))) {
    card = number;
    confirmed = true;
  }
  final nin = _nin.firstMatch(top.substring(15))?[0];
  DateTime? birth;
  if (first + 1 < lines.length) {
    final middle = lines[first + 1].padRight(30, '<');
    final date = _asDigits(middle.substring(0, 6));
    if (RegExp(r'^[0-9]{6}$').hasMatch(date) &&
        _checks(date, _asDigits(middle[6]))) {
      final year = 2000 + int.parse(date.substring(0, 2));
      final month = int.parse(date.substring(2, 4));
      final day = int.parse(date.substring(4, 6));
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        birth = DateTime(
          year > DateTime.now().year - 16 ? year - 100 : year,
          month,
          day,
        );
        confirmed = true;
      }
    }
  }
  String? surname;
  String? given;
  if (first + 2 < lines.length && lines[first + 2].contains('<<')) {
    final names = lines[first + 2].split('<<');
    final family = names.first.replaceAll('<', ' ').trim();
    final rest = names.skip(1).join(' ').replaceAll('<', ' ').trim();
    if (family.length >= 2) surname = family;
    if (rest.length >= 2) given = rest;
  }
  return IdReading(
    nin: nin,
    cardNumber: card,
    surname: surname,
    givenName: given,
    birthDate: birth,
    machineRead: confirmed,
  );
}

String? _after(List<String> lines, String label) {
  for (var index = 0; index < lines.length - 1; index++) {
    if (lines[index].contains(label)) return lines[index + 1].trim();
  }
  return null;
}

/// Pulls the card's fields out of recognised text, one line per text line.
IdReading parseIdText(String text) {
  final lines = text.toUpperCase().split('\n');
  final machine = parseMrz(lines);
  if (machine != null && machine.machineRead) return machine;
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
