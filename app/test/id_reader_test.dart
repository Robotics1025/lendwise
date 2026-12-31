import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/flow/id_reader.dart';
import 'package:lendwise_mobile/screens/verify/id_details_screen.dart';

void main() {
  test('reads the back of the card (machine-readable lines)', () {
    final d = readMrz([
      'Some header text',
      'IDUGA0123456785CF93102102ABCD<',
      '9310213F3010218UGA<<<<<<<<<<<6',
      'ATIM<<RUTH<NAKATO<<<<<<<<<<<<<',
    ])!;
    expect(d.cardNumber, '012345678');
    expect(d.nin, 'CF93102102ABCD');
    expect(d.dateOfBirth, DateTime(1993, 10, 21));
    expect(d.gender, Gender.female);
    expect(d.surname, 'ATIM');
    expect(d.givenName, 'RUTH');
    expect(d.otherNames, 'NAKATO');
  });

  test('reads the labelled front of the card', () {
    final d = readFront([
      'REPUBLIC OF UGANDA',
      'NATIONAL ID CARD',
      'SURNAME',
      'ATIM',
      'GIVEN NAME',
      'RUTH NAKATO',
      'NATIONALITY SEX DATE OF BIRTH',
      'UGA F 21.10.1993',
      'NIN',
      'CF93102102ABCD',
      'CARD NO. 012345678',
    ]);
    expect(d.surname, 'ATIM');
    expect(d.givenName, 'RUTH');
    expect(d.otherNames, 'NAKATO');
    expect(d.nin, 'CF93102102ABCD');
    expect(d.cardNumber, '012345678');
    expect(d.dateOfBirth, DateTime(1993, 10, 21));
    expect(d.gender, Gender.female);
  });

  test('fills only empty fields', () {
    final into = IdDetails(surname: 'TYPED');
    final filled = fillIdDetails(into, ['SURNAME', 'ATIM', 'NIN', 'CF93102102ABCD']);
    expect(filled, isTrue);
    expect(into.surname, 'TYPED');
    expect(into.nin, 'CF93102102ABCD');
  });

  test('reconstructs visual rows across a two-column side-by-side Uganda ID', () {
    final rows = orderOcrLines([
      const OcrLine('SURNAME', left: 40, top: 100, bottom: 122),
      const OcrLine('GIVEN NAME', left: 40, top: 140, bottom: 162),
      const OcrLine('SEX', left: 40, top: 180, bottom: 202),
      const OcrLine('DATE OF BIRTH', left: 40, top: 220, bottom: 242),
      const OcrLine('NIN', left: 40, top: 260, bottom: 282),
      const OcrLine('CARD NO.', left: 40, top: 300, bottom: 322),
      const OcrLine('TESTUSER', left: 320, top: 102, bottom: 124),
      const OcrLine('SPECIMEN DEMO', left: 320, top: 141, bottom: 163),
      const OcrLine('M', left: 320, top: 179, bottom: 201),
      const OcrLine('15.04.1995', left: 320, top: 221, bottom: 243),
      const OcrLine('CM95001100TEST', left: 320, top: 260, bottom: 282),
      const OcrLine('001234567', left: 320, top: 301, bottom: 323),
    ]);
    final d = readFront(rows);
    expect(d.surname, 'TESTUSER');
    expect(d.givenName, 'SPECIMEN');
    expect(d.otherNames, 'DEMO');
    expect(d.gender, Gender.male);
    expect(d.dateOfBirth, DateTime(1995, 4, 15));
    expect(d.nin, 'CM95001100TEST');
    expect(d.cardNumber, '001234567');
  });

  test('reconstructs visual rows on stacked NIRA card layout', () {
    final rows = orderOcrLines([
      const OcrLine('NATIONALITY', left: 40, top: 200, bottom: 220),
      const OcrLine('SEX', left: 220, top: 200, bottom: 220),
      const OcrLine('DATE OF BIRTH', left: 320, top: 200, bottom: 220),
      const OcrLine('UGA', left: 40, top: 235, bottom: 258),
      const OcrLine('F', left: 220, top: 235, bottom: 258),
      const OcrLine('21.10.1993', left: 320, top: 235, bottom: 258),
    ]);
    final d = readFront(rows);
    expect(d.gender, Gender.female);
    expect(d.dateOfBirth, DateTime(1993, 10, 21));
  });

  test('pairs flattened two-column block order without grabbing labels', () {
    final d = readFront([
      'REPUBLIC OF UGANDA',
      'NATIONAL ID CARD',
      'SURNAME',
      'GIVEN NAME',
      'SEX',
      'NATIONALITY',
      'DATE OF BIRTH',
      'NIN',
      'CARD NO.',
      'TESTUSER',
      'SPECIMEN DEMO',
      'M',
      'UGA',
      '15.04.1995',
      'CM95001100TEST',
      '001234567',
    ]);
    expect(d.surname, 'TESTUSER');
    expect(d.givenName, 'SPECIMEN');
    expect(d.otherNames, 'DEMO');
    expect(d.gender, Gender.male);
    expect(d.dateOfBirth, DateTime(1995, 4, 15));
    expect(d.nin, 'CM95001100TEST');
    expect(d.cardNumber, '001234567');
  });

  test('leaves fields empty instead of capturing adjacent labels', () {
    final d = readFront(['SURNAME', 'GIVEN NAME', 'SEX']);
    expect(d.surname, isEmpty);
    expect(d.givenName, isEmpty);
    expect(d.otherNames, isEmpty);
    expect(d.gender, isNull);
    expect(d.dateOfBirth, isNull);
    expect(d.nin, isEmpty);
    expect(d.cardNumber, isEmpty);
  });
}
