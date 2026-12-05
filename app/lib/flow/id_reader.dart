import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';

import '../screens/verify/id_details_screen.dart';

/// Reads a Ugandan National ID photo on the phone (Google ML Kit, no upload)
/// and fills in what it can. The borrower always checks the result on K3.
class IdReader {
  final _recognizer = TextRecognizer(script: TextRecognitionScript.latin);

  /// The text on the photo at [path], line by line; empty when nothing was read.
  Future<List<String>> lines(String path) async {
    try {
      final text = await _recognizer.processImage(InputImage.fromFilePath(path));
      return [
        for (final b in text.blocks)
          for (final l in b.lines) l.text,
      ];
    } catch (_) {
      return const [];
    }
  }

  Future<void> close() => _recognizer.close();
}

/// Fills the empty fields of [into] from what was read; returns whether anything was filled.
bool fillIdDetails(IdDetails into, List<String> lines) {
  final read = readMrz(lines) ?? IdDetails();
  final front = readFront(lines);
  var filled = false;
  void put(bool empty, void Function() set) {
    if (empty) {
      set();
      filled = true;
    }
  }

  for (final src in [read, front]) {
    if (src.surname.isNotEmpty) put(into.surname.isEmpty, () => into.surname = src.surname);
    if (src.givenName.isNotEmpty) put(into.givenName.isEmpty, () => into.givenName = src.givenName);
    if (src.otherNames.isNotEmpty) put(into.otherNames.isEmpty, () => into.otherNames = src.otherNames);
    if (src.dateOfBirth != null) put(into.dateOfBirth == null, () => into.dateOfBirth = src.dateOfBirth);
    if (src.gender != null) put(into.gender == null, () => into.gender = src.gender);
    if (src.nin.isNotEmpty) put(into.nin.isEmpty, () => into.nin = src.nin);
    if (src.cardNumber.isNotEmpty) put(into.cardNumber.isEmpty, () => into.cardNumber = src.cardNumber);
  }
  return filled;
}

final _nin = RegExp(r'\bC[MF][A-Z0-9]{12}\b');
final _card = RegExp(r'\b\d{9}\b');
final _date = RegExp(r'\b(\d{2})[./\- ](\d{2})[./\- ](\d{4})\b');

String _clean(String s) => s.toUpperCase().replaceAll(RegExp(r'[^A-Z\s\-]'), '').trim();

/// The labelled fields on the front of the card.
IdDetails readFront(List<String> lines) {
  final d = IdDetails();
  final up = [for (final l in lines) l.toUpperCase().trim()];
  String? after(bool Function(String) label) {
    for (var i = 0; i < up.length; i++) {
      if (!label(up[i])) continue;
      // The value is on the same line after the label, or on the next line.
      final same = up[i].split(RegExp(r':')).length > 1 ? up[i].split(':').last.trim() : '';
      if (same.isNotEmpty) return same;
      if (i + 1 < up.length) return up[i + 1];
    }
    return null;
  }

  final surname = after((l) => l.startsWith('SURNAME'));
  if (surname != null) d.surname = _clean(surname);
  final given = after((l) => l.startsWith('GIVEN NAME'));
  if (given != null) {
    final parts = _clean(given).split(RegExp(r'\s+'));
    d.givenName = parts.first;
    if (parts.length > 1) d.otherNames = parts.sublist(1).join(' ');
  }
  final all = up.join('\n');
  final nin = _nin.firstMatch(all.replaceAll(' ', ''));
  if (nin != null) d.nin = nin.group(0)!;
  for (final l in up) {
    if (l.contains('CARD')) {
      final m = _card.firstMatch(l.replaceAll(' ', ''));
      if (m != null) d.cardNumber = m.group(0)!;
    }
  }
  if (d.cardNumber.isEmpty) {
    final card = after((l) => l.startsWith('CARD NO'));
    final m = card == null ? null : _card.firstMatch(card.replaceAll(' ', ''));
    if (m != null) d.cardNumber = m.group(0)!;
  }
  final dob = after((l) => l.contains('DATE OF BIRTH'));
  final dm = dob == null ? null : _date.firstMatch(dob);
  if (dm != null) {
    d.dateOfBirth = DateTime.tryParse('${dm.group(3)}-${dm.group(2)}-${dm.group(1)}');
  }
  final sex = after((l) => l.startsWith('SEX'));
  if (sex != null) {
    final v = sex.replaceAll('SEX', '').trim();
    if (v.startsWith('F')) d.gender = Gender.female;
    if (v.startsWith('M')) d.gender = Gender.male;
  }
  // The NIN's second letter is the sex too.
  if (d.gender == null && d.nin.length > 1) {
    d.gender = d.nin[1] == 'F' ? Gender.female : Gender.male;
  }
  return d;
}

/// The machine-readable zone on the back (ICAO TD1: three lines of 30).
IdDetails? readMrz(List<String> lines) {
  final rows = [
    for (final l in lines)
      l.toUpperCase().replaceAll(' ', '').replaceAll('«', '<'),
  ].where((l) => l.length >= 25 && l.contains('<')).toList();
  final first = rows.indexWhere((l) => l.startsWith('ID') || l.startsWith('I<'));
  if (first < 0 || first + 2 >= rows.length) return null;
  final l1 = rows[first], l2 = rows[first + 1], l3 = rows[first + 2];
  final d = IdDetails();
  // Line 1: IDUGA, card number (9), check digit, then the NIN in the optional data.
  if (l1.length >= 14) {
    final card = l1.substring(5, 14).replaceAll('O', '0');
    if (RegExp(r'^\d{9}$').hasMatch(card)) d.cardNumber = card;
    // The check digit sits right before the NIN, so no word boundary here.
    final nin = RegExp(r'C[MF][A-Z0-9]{12}').firstMatch(l1.substring(14));
    if (nin != null) d.nin = nin.group(0)!;
  }
  // Line 2: date of birth YYMMDD, check digit, sex.
  final dob = RegExp(r'^(\d{2})(\d{2})(\d{2})\d([MF<])').firstMatch(l2.replaceAll('O', '0'));
  if (dob != null) {
    final yy = int.parse(dob.group(1)!);
    final now = DateTime.now().year % 100;
    final year = yy > now ? 1900 + yy : 2000 + yy;
    d.dateOfBirth = DateTime.tryParse('$year-${dob.group(2)}-${dob.group(3)}');
    if (dob.group(4) == 'F') d.gender = Gender.female;
    if (dob.group(4) == 'M') d.gender = Gender.male;
  }
  // Line 3: SURNAME<<GIVEN<OTHER
  final names = l3.split('<<');
  if (names.isNotEmpty && names.first.isNotEmpty) d.surname = names.first.replaceAll('<', ' ').trim();
  if (names.length > 1) {
    final given = names[1].split('<').where((s) => s.isNotEmpty).toList();
    if (given.isNotEmpty) d.givenName = given.first;
    if (given.length > 1) d.otherNames = given.sublist(1).join(' ');
  }
  return d;
}
