import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lendwise_mobile/core/widgets/lendwise_ui.dart';

import 'support/fake_backend.dart';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/core/validation/form_rules.dart';
import 'package:lendwise_mobile/data/api_errors.dart';
import 'package:lendwise_mobile/data/credit_api.dart';

TextEditingValue _type(TextInputFormatter f, String old, String text) =>
    f.formatEditUpdate(
      TextEditingValue(text: old),
      TextEditingValue(text: text),
    );

String _chain(List<TextInputFormatter> formatters, String text) {
  var value = TextEditingValue(text: text);
  for (final f in formatters) {
    value = f.formatEditUpdate(const TextEditingValue(), value);
  }
  return value.text;
}

void main() {
  group('pinProblem', () {
    test('refuses the PINs people guess first', () {
      for (final pin in [
        '0000', '9999', '1234', '4321', '6789', // repeats and runs
        '1212', '4545', // pairs
        '1122', '7788', // doubles
        '1221', // mirrored
        '2580', '0852', '1357', '1004', '2000', '6969',
      ]) {
        expect(pinProblem(pin), contains('too easy'), reason: pin);
      }
    });

    test('accepts an ordinary PIN and asks for 4 digits', () {
      expect(pinProblem('4829'), isNull);
      expect(pinProblem('3071'), isNull);
      expect(pinProblem('12a4'), 'Enter exactly 4 digits.');
      expect(pinProblem('123'), 'Enter exactly 4 digits.');
    });

    test('a new PIN must differ from the current one', () {
      expect(newPinProblem('4829', '4829'), contains('different'));
      expect(newPinProblem('4829', '3071'), isNull);
      expect(newPinProblem('4829', '1111'), contains('too easy'));
    });
  });

  group('NIN and card', () {
    test('NIN format with plain messages', () {
      expect(ninProblem(''), isNull);
      expect(ninProblem('CM12345678ABCD'), isNull);
      expect(ninProblem('XM12345678ABCD'), contains('CM or CF'));
      expect(ninProblem('CX12345678ABCD'), contains('CM or CF'));
      expect(ninProblem('CM1234'), contains('14'));
      expect(ninValid('cm12345678abcd'), isTrue);
    });

    test('NIN input keeps letters and digits, in capitals, at most 14', () {
      expect(_chain(ninFormatters, 'cm-12 345678abcdXYZ'), 'CM12345678ABCD');
    });

    test('card number is digits only, 9 of them', () {
      expect(_chain(cardFormatters, '12a3456789012'), '123456789');
      expect(cardProblem('1234'), contains('9 digits'));
      expect(cardProblem('123456789'), isNull);
    });

    test('second letter of the NIN must match the gender', () {
      expect(ninGenderProblem('CM12345678ABCD', 'male'), isNull);
      expect(ninGenderProblem('CF12345678ABCD', 'female'), isNull);
      expect(ninGenderProblem('CM12345678ABCD', 'female'), contains('man'));
      expect(ninGenderProblem('CF12345678ABCD', 'male'), contains('woman'));
      expect(ninGenderProblem('CF12345678ABCD', null), isNull);
    });
  });

  group('names', () {
    test('letters, spaces, apostrophes, hyphens and full stops only', () {
      expect(nameProblem("O'Neil-Okello Jr."), isNull);
      expect(nameProblem('Nakato2'), 'Use letters only.');
      expect(nameProblem('A'), contains('2 letters'));
      expect(nameProblem(''), isNull);
      expect(_type(nameFormatters.first, '', 'Ok3llo!').text, 'Okllo');
    });

    test('the whole name is at most 100 letters', () {
      expect(fullNameProblem(['A' * 50, 'B' * 49]), isNull);
      expect(fullNameProblem(['A' * 50, 'B' * 50, 'C']), contains('too long'));
    });

    test('notices a name changed from what the ID showed', () {
      expect(differsFromId('NAKATO', 'Nakato'), isFalse);
      expect(differsFromId('NAKATO ', 'NAKATO'), isFalse);
      expect(differsFromId('NAMUGGA', 'NAKATO'), isTrue);
      expect(differsFromId('NAMUGGA', null), isFalse);
    });
  });

  group('dates', () {
    test('days in the month, leap years included', () {
      expect(daysInMonth(2001, 2), 28);
      expect(daysInMonth(2000, 2), 29);
      expect(daysInMonth(null, 2), 29);
      expect(daysInMonth(1990, 4), 30);
      expect(daysInMonth(1990, null), 31);
    });

    test('age must be 18 to 75', () {
      final today = DateTime(2026, 6, 15);
      expect(ageOn(today, 2008, 6, 16), 17);
      expect(ageOn(today, 2008, 6, 15), 18);
      expect(ageProblem(17), contains('at least 18'));
      expect(ageProblem(76), contains('18 to 75'));
      expect(ageProblem(18), isNull);
      expect(ageProblem(75), isNull);
    });
  });

  group('phones, email, lengths', () {
    test('mobile money must be MTN or Airtel', () {
      expect(mobileMoneyProblem('0772123456'), isNull);
      expect(mobileMoneyProblem('0701234567'), isNull);
      expect(mobileMoneyProblem('077212'), ugandaNumberHint);
      expect(mobileMoneyProblem('0712345678'), contains('MTN or Airtel'));
      expect(mobileMoneyProblem(''), isNull);
    });

    test('email format', () {
      expect(emailProblem('a.b@example.co.ug'), isNull);
      expect(emailProblem('a@b'), contains('name@example.com'));
      expect(emailProblem(''), isNull);
    });

    test('length by code points', () {
      expect(lengthProblem('a', min: 2, max: 300), contains('at least 2'));
      expect(lengthProblem('ab', min: 2, max: 300), isNull);
      expect(lengthProblem('x' * 301, min: 2, max: 300), contains('Too long'));
    });

    test('code point limit counts emoji as one each', () {
      const f = CodePointLimitFormatter(3);
      expect(_type(f, '', '😀😀😀').text, '😀😀😀');
      expect(_type(f, '', '😀😀😀😀').text, '😀😀😀');
      expect(codePointCounter('😀a', 2000), '2 / 2000');
    });
  });

  group('amounts', () {
    test('thousands separators with a maximum length', () {
      const f = ThousandsFormatter(maxDigits: 6);
      expect(_type(f, '', '1234567').text, '');
      expect(_type(f, '', '123456').text, '123,456');
      expect(_type(f, '', '0050').text, '50');
      expect(parseAmount('1,250,000'), 1250000);
    });
  });

  group('API errors', () {
    test('known codes become plain sentences', () {
      expect(
        apiErrorMessage(409, {'error': 'nin_in_use', 'detail': 'x'}),
        contains('already linked'),
      );
      expect(
        apiErrorMessage(409, {'error': 'profile_locked', 'detail': 'x'}),
        contains('locked'),
      );
      expect(
        apiErrorMessage(422, {'error': 'nin_gender_mismatch'}),
        contains('gender'),
      );
      expect(
        apiErrorMessage(409, {'error': 'duplicate_document'}),
        contains('already sent'),
      );
    });

    test('every borrower-facing backend code has its own sentence', () {
      const codes = {
        'phone_not_verified': 'verify your phone',
        'payout_number_mismatch': 'number you signed in with',
        'unknown_district': 'district',
        'identity_mismatch': 'National ID',
        'term_not_allowed': 'repayment period',
        'term_too_short': 'repayment period',
        'repayment_below_minimum': 'UGX 500',
        'identity_not_submitted': 'Send your ID',
        'assistant_rate_limited': 'moment',
        'invalid_phone_token': 'Sign in again',
        'authentication_required': 'Sign in again',
        'card_checkout_unavailable': 'Mobile Money',
        'invalid_credentials': 'email or password',
        'invalid_or_expired_token': 'expired',
      };
      for (final entry in codes.entries) {
        expect(
          apiErrorMessage(422, {'error': entry.key, 'detail': 'raw'}),
          contains(entry.value),
          reason: entry.key,
        );
      }
    });

    test('validation fields are listed with their names', () {
      final body = {
        'error': 'invalid_request',
        'detail': 'Check the highlighted details.',
        'fields': [
          {'field': 'profile.address', 'message': 'is too long'},
          {'field': 'full_name', 'message': 'Full name is required'},
        ],
      };
      expect(
        apiErrorMessage(422, body),
        'Address: is too long\nFull name is required',
      );
      expect(apiFieldErrors(body)['profile.address'], 'is too long');
    });

    test('unknown codes fall back to detail, then a generic line', () {
      expect(
        apiErrorMessage(409, {'error': 'other', 'detail': 'Nope.'}),
        'Nope.',
      );
      expect(apiErrorMessage(500, null), contains('(500)'));
    });

    test('CreditApi throws the mapped message', () async {
      final api = CreditApi(
        baseUrl: 'https://api.example.test',
        client: MockClient(
          (_) async => http.Response(
            '{"error":"nin_in_use","detail":"NIN already registered"}',
            409,
          ),
        ),
      );
      await expectLater(
        api.request('PUT', '/v1/me/identity', body: {}),
        throwsA(
          isA<ApiException>()
              .having((e) => e.message, 'message', contains('already linked'))
              .having((e) => e.status, 'status', 409),
        ),
      );
    });

    test(
      'CreditApi keeps per-field messages for screens to show in place',
      () async {
        final api = CreditApi(
          baseUrl: 'https://api.example.test',
          client: MockClient(
            (_) async => http.Response(
              '{"error":"invalid_request","detail":"Check the details.",'
              '"fields":[{"field":"profile.address","message":"Address is too long."}]}',
              422,
            ),
          ),
        );
        await expectLater(
          api.request('PUT', '/v1/me/identity', body: {}),
          throwsA(
            isA<ApiException>()
                .having((e) => e.code, 'code', 'invalid_request')
                .having((e) => e.fields, 'fields', {
                  'profile.address': 'Address is too long.',
                })
                .having((e) => e.message, 'message', 'Address is too long.'),
          ),
        );
      },
    );
  });

  testWidgets('a disabled button says why, an enabled one does not', (
    tester,
  ) async {
    await tester.pumpWidget(
      themed(
        const Scaffold(
          body: Column(
            children: [
              PrimaryButton(
                label: 'Continue',
                onPressed: null,
                disabledReason: 'Choose your gender',
              ),
            ],
          ),
        ),
      ),
    );
    expect(find.text('Choose your gender'), findsOneWidget);
    await tester.pumpWidget(
      themed(
        Scaffold(
          body: Column(
            children: [
              PrimaryButton(
                label: 'Continue',
                onPressed: () {},
                disabledReason: 'Choose your gender',
              ),
            ],
          ),
        ),
      ),
    );
    expect(find.text('Choose your gender'), findsNothing);
  });
}
