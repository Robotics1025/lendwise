import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';

import '../screens/verify/id_details_screen.dart';

/// One OCR line with its image bounding box, used to reconstruct visual rows across columns.
class OcrLine {
  const OcrLine(this.text, {required this.left, required this.top, required this.bottom});

  final String text;
  final double left;
  final double top;
  final double bottom;

  double get height => (bottom - top).abs().clamp(1.0, double.infinity);
  double get centerY => (top + bottom) / 2;
}

/// Orders OCR lines top-to-bottom and merges elements on the same visual row left-to-right.
List<String> orderOcrLines(List<OcrLine> items) {
  final nonEmpty = [for (final item in items) if (item.text.trim().isNotEmpty) item];
  if (nonEmpty.isEmpty) return const [];
  nonEmpty.sort((a, b) {
    final dy = a.centerY.compareTo(b.centerY);
    return dy != 0 ? dy : a.left.compareTo(b.left);
  });
  final rows = <List<OcrLine>>[];
  for (final item in nonEmpty) {
    List<OcrLine>? target;
    for (final row in rows) {
      final avgY = row.fold<double>(0, (s, e) => s + e.centerY) / row.length;
      final avgH = row.fold<double>(0, (s, e) => s + e.height) / row.length;
      final tol = (item.height < avgH ? item.height : avgH) * 0.6;
      if ((item.centerY - avgY).abs() <= tol) {
        target = row;
        break;
      }
    }
    if (target != null) {
      target.add(item);
    } else {
      rows.add([item]);
    }
  }
  return [
    for (final row in rows)
      (row..sort((a, b) => a.left.compareTo(b.left))).map((e) => e.text.trim()).join(' '),
  ];
}

/// Reads a Ugandan National ID photo on the phone (Google ML Kit, no upload)
/// and fills in what it can. The borrower always checks the result on K3.
class IdReader {
  final _recognizer = TextRecognizer(script: TextRecognitionScript.latin);

  /// The text on the photo at [path], ordered into visual rows; empty when nothing was read.
  Future<List<String>> lines(String path) async {
    try {
      final text = await _recognizer.processImage(InputImage.fromFilePath(path));
      final items = <OcrLine>[
        for (final b in text.blocks)
          for (final l in b.lines)
            OcrLine(
              l.text,
              left: l.boundingBox.left,
              top: l.boundingBox.top,
              bottom: l.boundingBox.bottom,
            ),
      ];
      return orderOcrLines(items);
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
final _sexToken = RegExp(r'\b(FEMALE|MALE|F|M)\b');

const _cardHeaders = <String>[
  'REPUBLIC OF UGANDA',
  'NATIONAL IDENTIFICATION CARD',
  'NATIONAL ID CARD',
  'NATIONAL ID',
];

const _fieldLabels = <String>[
  'NATIONAL IDENTIFICATION CARD',
  'REPUBLIC OF UGANDA',
  'NATIONAL ID CARD',
  'HOLDER S SIGNATURE',
  'HOLDERS SIGNATURE',
  'DATE OF EXPIRY',
  'DATE OF BIRTH',
  'DATE OF ISSUE',
  'GIVEN NAMES',
  'OTHER NAMES',
  'EXPIRY DATE',
  'CARD NUMBER',
  'DOCUMENT NO',
  'NATIONALITY',
  'NATIONAL ID',
  'GIVEN NAME',
  'OTHER NAME',
  'SIGNATURE',
  'CARD NO',
  'SURNAME',
  'GENDER',
  'SEX',
  'DOB',
  'NIN',
];

String _norm(String s) =>
    s.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]+'), ' ').trim();

bool _isCardHeader(String line) {
  final n = _norm(line);
  return _cardHeaders.contains(n);
}

/// True when [line] contains only known Uganda National ID header/field labels.
bool _isFieldLabel(String line) {
  var rest = _norm(line);
  if (rest.isEmpty) return false;
  var matched = false;
  while (rest.isNotEmpty) {
    String? hit;
    for (final label in _fieldLabels) {
      if (rest == label || rest.startsWith('$label ')) {
        hit = label;
        break;
      }
    }
    if (hit == null) return false;
    matched = true;
    rest = rest.substring(hit.length).trim();
  }
  return matched;
}

String _clean(String s) => s.toUpperCase().replaceAll(RegExp(r'[^A-Z\s\-]'), '').trim();

/// Pairs flattened two-column runs (`k` consecutive field-label lines followed by `k` value lines).
Map<int, String> _pairColumnBlocks(List<String> up) {
  final paired = <int, String>{};
  var i = 0;
  while (i < up.length) {
    if (!_isFieldLabel(up[i]) || _isCardHeader(up[i])) {
      i++;
      continue;
    }
    var end = i;
    while (end < up.length && _isFieldLabel(up[end]) && !_isCardHeader(up[end])) {
      end++;
    }
    final count = end - i;
    if (count >= 2) {
      for (var j = 0; j < count; j++) {
        final valueIndex = end + j;
        if (valueIndex >= up.length || _isFieldLabel(up[valueIndex])) break;
        paired[i + j] = up[valueIndex];
      }
    }
    i = end;
  }
  return paired;
}

/// The labelled fields on the front of the card.
IdDetails readFront(List<String> lines) {
  final d = IdDetails();
  final up = [for (final l in lines) l.toUpperCase().trim()];
  final pairedValues = _pairColumnBlocks(up);

  String? after(List<String> prefixes, {bool contains = false}) {
    final sorted = [...prefixes]..sort((a, b) => b.length.compareTo(a.length));
    for (var i = 0; i < up.length; i++) {
      final line = up[i];
      String? matchedPrefix;
      var matchEnd = -1;
      for (final prefix in sorted) {
        if (line.startsWith(prefix)) {
          final boundary = line.length == prefix.length ||
              !RegExp(r'[A-Z0-9]').hasMatch(line[prefix.length]);
          if (boundary) {
            matchedPrefix = prefix;
            matchEnd = prefix.length;
            break;
          }
        }
        if (contains) {
          final m = RegExp('\\b${RegExp.escape(prefix)}\\b').firstMatch(line);
          if (m != null) {
            matchedPrefix = prefix;
            matchEnd = m.end;
            break;
          }
        }
      }
      if (matchedPrefix == null) continue;
      final same = line.substring(matchEnd).replaceFirst(RegExp(r'^[\s:.\-]+'), '').trim();
      if (same.isNotEmpty && !_isFieldLabel(same)) return same;
      final paired = pairedValues[i];
      if (paired != null) return paired;
      if (i + 1 < up.length && !_isFieldLabel(up[i + 1])) return up[i + 1];
    }
    return null;
  }

  final surname = after(['SURNAME']);
  if (surname != null) d.surname = _clean(surname);
  final given = after(['GIVEN NAMES', 'GIVEN NAME']);
  if (given != null) {
    final parts = _clean(given).split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isNotEmpty) {
      d.givenName = parts.first;
      if (parts.length > 1) d.otherNames = parts.sublist(1).join(' ');
    }
  }
  if (d.otherNames.isEmpty) {
    final other = after(['OTHER NAMES', 'OTHER NAME']);
    if (other != null) d.otherNames = _clean(other);
  }
  final all = up.join('\n');
  final ninField = after(['NIN']);
  final nin = _nin.firstMatch(all) ??
      (ninField == null ? null : _nin.firstMatch(ninField.replaceAll(' ', ''))) ??
      _nin.firstMatch(all.replaceAll(' ', ''));
  if (nin != null) d.nin = nin.group(0)!;
  for (final l in up) {
    if (l.contains('CARD')) {
      final m = _card.firstMatch(l.replaceAll(' ', ''));
      if (m != null) d.cardNumber = m.group(0)!;
    }
  }
  if (d.cardNumber.isEmpty) {
    final card = after(['CARD NUMBER', 'CARD NO.', 'CARD NO', 'DOCUMENT NO']);
    final m = card == null ? null : _card.firstMatch(card.replaceAll(' ', ''));
    if (m != null) d.cardNumber = m.group(0)!;
  }
  final dob = after(['DATE OF BIRTH', 'DOB'], contains: true);
  final dm = dob == null ? null : _date.firstMatch(dob);
  if (dm != null) {
    d.dateOfBirth = DateTime.tryParse('${dm.group(3)}-${dm.group(2)}-${dm.group(1)}');
  }
  final sex = after(['SEX', 'GENDER'], contains: true);
  if (sex != null) {
    final sm = _sexToken.firstMatch(sex);
    if (sm != null) {
      final token = sm.group(1)!;
      if (token.startsWith('F')) d.gender = Gender.female;
      if (token.startsWith('M')) d.gender = Gender.male;
    }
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
