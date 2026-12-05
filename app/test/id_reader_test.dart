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
}
