import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../data/mobile_money.dart';

/// Borrower-facing input rules shared by the forms. Each `...Problem` returns a plain sentence
/// to show under the field, or null when the value is acceptable.

// ---------------------------------------------------------------------------------------------
// PINs

const _keypadLines = {
  '2580', '0852', // the middle column, top to bottom and back
  '1478', '8741', '3698', '8963', // down a side and along the bottom
  '1357', '7531', '2468', '8642', '3579', '9753', '1379', '9731',
  '1593', '3951', '7539', '9357', // diagonals
};
const _commonPins = {'1004', '2000', '6969', '1001', '1010', '0101', '1999'};

/// Why a new PIN would be refused; null when it is acceptable. Stricter than the backend:
/// it also refuses the PINs people guess first (1212, 1122, 2580, 0000 and the like).
String? pinProblem(String pin) {
  if (!RegExp(r'^\d{4}$').hasMatch(pin)) return 'Enter exactly 4 digits.';
  const digits = '0123456789';
  const reversed = '9876543210';
  final d = pin.split('');
  final allSame = d.toSet().length == 1;
  final sequence = digits.contains(pin) || reversed.contains(pin);
  final repeatsPair = d[0] == d[2] && d[1] == d[3]; // 1212
  final doubled = d[0] == d[1] && d[2] == d[3]; // 1122
  final mirrored = d[0] == d[3] && d[1] == d[2]; // 1221
  if (allSame ||
      sequence ||
      repeatsPair ||
      doubled ||
      mirrored ||
      _keypadLines.contains(pin) ||
      _commonPins.contains(pin)) {
    return 'That PIN is too easy to guess. Choose another.';
  }
  return null;
}

/// [pinProblem] for a change of PIN, which must also differ from the current one.
String? newPinProblem(String current, String next) {
  if (next.length == 4 && next == current) {
    return 'Your new PIN must be different from your current PIN.';
  }
  return pinProblem(next);
}

// ---------------------------------------------------------------------------------------------
// National ID

final _ninPattern = RegExp(r'^C[MF][A-Z0-9]{12}$');

/// Letters and digits only, in capitals, at most 14.
final ninFormatters = <TextInputFormatter>[
  FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]')),
  const UpperCaseFormatter(),
  LengthLimitingTextInputFormatter(14),
];

/// Digits only, at most 9.
final cardFormatters = <TextInputFormatter>[
  FilteringTextInputFormatter.digitsOnly,
  LengthLimitingTextInputFormatter(9),
];

/// Null while empty (nothing to complain about yet) or valid.
String? ninProblem(String raw) {
  final nin = raw.trim().toUpperCase();
  if (nin.isEmpty || _ninPattern.hasMatch(nin)) return null;
  if (!nin.startsWith('C') || (nin.length > 1 && !'MF'.contains(nin[1]))) {
    return 'A Uganda NIN starts with CM or CF.';
  }
  return 'A NIN has 14 letters and numbers.';
}

bool ninValid(String raw) => _ninPattern.hasMatch(raw.trim().toUpperCase());

String? cardProblem(String raw) {
  final card = raw.trim();
  if (card.isEmpty || RegExp(r'^\d{9}$').hasMatch(card)) return null;
  return 'The card number is 9 digits.';
}

bool cardValid(String raw) => RegExp(r'^\d{9}$').hasMatch(raw.trim());

/// The NIN's second letter is M for men and F for women.
String? ninGenderProblem(String nin, String? gender) {
  final value = nin.trim().toUpperCase();
  if (gender == null || !ninValid(value)) return null;
  final ninGender = value[1] == 'M' ? 'male' : 'female';
  if (ninGender == gender) return null;
  return 'Your NIN is for a ${ninGender == 'male' ? 'man' : 'woman'}. '
      'Check the gender you chose, or the NIN.';
}

// ---------------------------------------------------------------------------------------------
// Names

const nameMaxLength = 50;
const fullNameMaxLength = 100;

/// Letters, spaces, apostrophes, hyphens and full stops.
final nameFormatters = <TextInputFormatter>[
  FilteringTextInputFormatter.allow(RegExp(r"[\p{L} '\-.]", unicode: true)),
  LengthLimitingTextInputFormatter(nameMaxLength),
];

String? nameProblem(String raw, {bool required = true}) {
  final name = raw.trim();
  if (name.isEmpty) return null;
  if (!RegExp(r"^[\p{L} '\-.]+$", unicode: true).hasMatch(name)) {
    return 'Use letters only.';
  }
  if (required && name.length < 2) return 'Enter at least 2 letters.';
  if (name.length > nameMaxLength) return 'Too long.';
  return null;
}

String? fullNameProblem(List<String> parts) {
  final full = parts.map((p) => p.trim()).where((p) => p.isNotEmpty).join(' ');
  return full.length > fullNameMaxLength
      ? 'Your full name is too long. Use at most $fullNameMaxLength letters in all.'
      : null;
}

/// True when the borrower changed a name the ID showed into something else entirely.
bool differsFromId(String typed, String? read) {
  if (read == null || read.trim().isEmpty) return false;
  String clean(String s) =>
      s.toUpperCase().replaceAll(RegExp(r'[^A-Z]', unicode: true), '');
  return clean(typed) != clean(read);
}

// ---------------------------------------------------------------------------------------------
// Dates

/// Days in [month] of [year]; February has 29 until the year is known.
int daysInMonth(int? year, int? month) {
  if (month == null) return 31;
  return DateTime(year ?? 2000, month + 1, 0).day;
}

int ageOn(DateTime today, int year, int month, int day) {
  final passed =
      today.month > month || (today.month == month && today.day >= day);
  return today.year - year - (passed ? 0 : 1);
}

String? ageProblem(int? age) {
  if (age == null) return null;
  if (age < 18) return 'You must be at least 18 to borrow.';
  if (age > 75) return 'LendWise lends to people aged 18 to 75.';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Phones and email

const ugandaNumberHint = 'Enter a Uganda mobile number like 0772 123 456';

/// Null when the number is a complete MTN or Airtel number, or still empty.
String? mobileMoneyProblem(String raw) {
  if (raw.trim().isEmpty) return null;
  final msisdn = normaliseMsisdn(raw);
  if (msisdn == null) return ugandaNumberHint;
  if (networkOf(msisdn) == null) {
    return 'Use an MTN or Airtel Mobile Money number.';
  }
  return null;
}

final _email = RegExp(
  r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$",
);

String? emailProblem(String raw) {
  final email = raw.trim();
  if (email.isEmpty || _email.hasMatch(email)) return null;
  return 'Enter an email address like name@example.com.';
}

/// Same rule for a free-text field: null if within [min]..[max] once trimmed, or empty.
String? lengthProblem(String raw, {int min = 0, required int max}) {
  final length = raw.trim().runes.length;
  if (length == 0) return null;
  if (length < min) return 'Enter at least $min characters.';
  if (length > max) return 'Too long. Use at most $max characters.';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Amounts

String groupThousands(int value) => value.toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => ',',
);

/// Digits typed as 1,234,567, with at most [maxDigits] digits.
class ThousandsFormatter extends TextInputFormatter {
  final int maxDigits;
  const ThousandsFormatter({this.maxDigits = 12});

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length > maxDigits) return oldValue;
    digits = digits.replaceFirst(RegExp(r'^0+(?=\d)'), '');
    if (digits.isEmpty) return const TextEditingValue();
    final text = groupThousands(int.parse(digits));
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}

/// The whole number in "1,234" or null.
int? parseAmount(String raw) =>
    int.tryParse(raw.replaceAll(RegExp(r'[,\s]'), ''));

// ---------------------------------------------------------------------------------------------
// Text

class UpperCaseFormatter extends TextInputFormatter {
  const UpperCaseFormatter();
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) => newValue.copyWith(text: newValue.text.toUpperCase());
}

/// Caps text at [max] Unicode code points (the unit the backend counts), not UTF-16 units.
class CodePointLimitFormatter extends TextInputFormatter {
  final int max;
  const CodePointLimitFormatter(this.max);

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final runes = newValue.text.runes;
    if (runes.length <= max) return newValue;
    if (oldValue.text.runes.length >= max) return oldValue;
    final text = String.fromCharCodes(runes.take(max));
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}

/// Longest support or chat message, in code points, as the backend counts.
const messageMaxLength = 2000;

/// A message box's counter for [text]: hidden until it nears the limit, so short chats stay
/// clean. Use from `TextField.buildCounter`.
Widget? messageCounter(BuildContext context, String text) {
  final used = text.runes.length;
  if (used < messageMaxLength - 200) return null;
  return Text(
    codePointCounter(text, messageMaxLength),
    style: TextStyle(
      fontSize: 12,
      color: used >= messageMaxLength
          ? Theme.of(context).colorScheme.error
          : Theme.of(context).hintColor,
    ),
  );
}

/// "123 / 2000" for a counter under a message box.
String codePointCounter(String text, int max) => '${text.runes.length} / $max';
