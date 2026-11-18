import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:image/image.dart' as img;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/core/theme/app_theme.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/data/phone_auth.dart';
import 'package:lendwise_mobile/features/auth/get_started_screen.dart';
import 'package:lendwise_mobile/features/auth/phone_sign_in_screen.dart';
import 'package:lendwise_mobile/features/auth/sms_code.dart';
import 'package:lendwise_mobile/features/auth/welcome_screen.dart';
import 'package:lendwise_mobile/features/dashboard/home_screen.dart';
import 'package:lendwise_mobile/features/kyc/credit_questions_screen.dart';
import 'package:lendwise_mobile/features/kyc/face_capture_screen.dart';
import 'package:lendwise_mobile/features/kyc/id_reader.dart';
import 'package:lendwise_mobile/features/kyc/identity_submission_screen.dart';
import 'package:lendwise_mobile/features/kyc/selfie_quality.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'widget_test.dart' show session;

class RecordingPhone implements PhoneAuthentication {
  String? number;

  @override
  Future<String> confirm(String verificationId, String code) async {
    expect(code, '123456');
    return 'firebase-phone-token';
  }

  @override
  Future<void> send({
    required String number,
    required void Function(String) codeSent,
    required void Function(String) completed,
    required void Function(Object) failed,
  }) async {
    this.number = number;
    codeSent('verification-id');
  }
}

AppState stateWith(MockClientHandler handler) => AppState(
  api: CreditApi(
    baseUrl: 'https://api.example.test',
    client: MockClient(handler),
  ),
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('a picked contact becomes a local number', () {
    expect(localFromContact('+256 (772) 123-456'), '0772123456');
    expect(localFromContact('0772 123456'), '0772123456');
    expect(localFromContact('+254712345678'), isNull);
  });

  test('phone numbers normalise to Uganda international format', () {
    expect(internationalPhone('0772 123456'), '+256772123456');
    expect(internationalPhone('256772123456'), '+256772123456');
    expect(internationalPhone('077-212-3456'), '+256772123456');
    expect(internationalPhone('0412123456'), isNull);
  });

  test('fake SMS needs the right code and proves the number', () async {
    final fake = FakePhoneAuthentication();
    var verification = '';
    await fake.send(
      number: '+256772123456',
      codeSent: (id) => verification = id,
      completed: (_) {},
      failed: (_) {},
    );
    await expectLater(fake.confirm(verification, '000000'), throwsStateError);
    expect(
      await fake.confirm(verification, fakeSmsCode),
      'dev-sms:+256772123456',
    );
  });

  test('fake SMS is off unless the build asks for it', () {
    expect(fakeSmsEnabled, false);
    expect(defaultPhoneAuthentication(), isA<FirebasePhoneAuthentication>());
  });

  for (final (name, theme) in [
    ('light', AppTheme.lightTheme),
    ('dark', AppTheme.darkTheme),
  ]) {
    testWidgets('number and SMS code sign the borrower in ($name)', (
      tester,
    ) async {
      final bodies = <Object?>[];
      final state = stateWith((request) async {
        if (request.url.path == '/v1/auth/phone/status') {
          return http.Response('{"pin_set":false}', 200);
        }
        bodies.add(jsonDecode(request.body));
        return http.Response(jsonEncode(session()), 200);
      });
      final phone = RecordingPhone();
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: PhoneSignInScreen(appState: state, phoneAuthentication: phone),
        ),
      );
      state.referralCode = 'AB-123';
      final button = find.widgetWithText(FilledButton, 'Continue');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await tester.enterText(find.byType(TextField), '0772123456');
      await tester.pump();
      expect(find.text('077-212-3456'), findsWidgets);
      expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
      await tester.tap(button);
      await tester.pump();
      expect(phone.number, '+256772123456');
      expect(find.text('Confirm your phone'), findsOneWidget);
      expect(find.textContaining('Resend (00:'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Create your PIN'), findsOneWidget);
      expect(bodies, isEmpty);
      await tester.enterText(find.byType(TextField), '1234');
      await tester.pump();
      expect(find.textContaining('too easy'), findsOneWidget);
      // One entry creates the account and signs in: no repeat PIN.
      await tester.enterText(find.byType(TextField), '4071');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(bodies.single, {
        'id_token': 'firebase-phone-token',
        'pin': '4071',
        'referral_code': 'AB-123',
      });
      expect(state.signedIn, true);
    });
  }

  testWidgets('a known number enters its PIN once, and can reset it', (
    tester,
  ) async {
    final bodies = <Object?>[];
    final state = stateWith((request) async {
      if (request.url.path == '/v1/auth/phone/status') {
        return http.Response('{"pin_set":true}', 200);
      }
      bodies.add([request.url.path, jsonDecode(request.body)]);
      return http.Response('{"detail":"That PIN is incorrect."}', 401);
    });
    await tester.pumpWidget(
      MaterialApp(
        home: PhoneSignInScreen(
          appState: state,
          phoneAuthentication: RecordingPhone(),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField), '0772123456');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
    await tester.pump();
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('Enter your PIN'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '9402');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('That PIN is incorrect.'), findsOneWidget);
    expect(bodies.single, [
      '/v1/auth/phone',
      {'id_token': 'firebase-phone-token', 'pin': '9402'},
    ]);
    await tester.tap(find.text('Forgot PIN?'));
    await tester.pump();
    expect(find.text('Reset your PIN'), findsOneWidget);
  });

  testWidgets('ID details unlock only when valid, then ask for a selfie', (
    tester,
  ) async {
    final calls = <String>[];
    final state = stateWith((request) async {
      calls.add('${request.method} ${request.url.path}');
      if (request.method == 'GET') {
        return http.Response(
          jsonEncode({
            'status': 'in_progress',
            'documents': [
              {'kind': 'id_front'},
              {'kind': 'id_back'},
            ],
          }),
          200,
        );
      }
      return http.Response('{}', 200);
    });
    await tester.pumpWidget(
      MaterialApp(home: IdentitySubmissionScreen(appState: state)),
    );
    await tester.pumpAndSettle();
    expect(find.text('ID card details'), findsOneWidget);
    final confirm = find.widgetWithText(FilledButton, 'Confirm');
    expect(tester.widget<FilledButton>(confirm).onPressed, isNull);
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'CF90012345678A');
    await tester.enterText(fields.at(1), '012345678');
    await tester.pump();
    expect(tester.widget<FilledButton>(confirm).onPressed, isNotNull);
    await tester.tap(confirm);
    await tester.pumpAndSettle();
    expect(find.text('Take a selfie'), findsOneWidget);
    expect(find.text('Open front camera'), findsOneWidget);
  });

  test('a refused photo is explained in plain words', () {
    expect(
      uploadErrorMessage({
        'error': 'image_too_small',
        'detail': 'the short side of the image must be at least 600 px',
      }),
      contains('too small to read'),
    );
    expect(uploadErrorMessage({'detail': 'Other'}), 'Other');
    expect(uploadErrorMessage(null), 'Upload failed. Please try again.');
  });

  group('reading an ID', () {
    const sample = '''REPUBLIC OF UGANDA
SURNAME
NAKATO
GIVEN NAME
AMINA
NATIONALITY SEX
UGA F
DATE OF BIRTH
17.05.1990
NIN CARD NO.
CF90012345678A 012345678
''';

    test('finds every field on the card', () {
      final reading = parseIdText(sample);
      expect(reading.nin, 'CF90012345678A');
      expect(reading.cardNumber, '012345678');
      expect(reading.surname, 'NAKATO');
      expect(reading.givenName, 'AMINA');
      expect(reading.birthDate, DateTime(1990, 5, 17));
    });

    String mrzBack({String card = '012345678', String birth = '900517'}) {
      final top = 'IDUGA$card${mrzCheckDigit(card)}CF90012345678A<'.padRight(
        30,
        '<',
      );
      final middle = '$birth${mrzCheckDigit(birth)}F3001012UGA'.padRight(
        30,
        '<',
      );
      return '$top\n$middle\nNAKATO<<AMINA<GRACE'.padRight(30, '<');
    }

    test('reads the machine lines and trusts their check digits', () {
      final reading = parseIdText(mrzBack());
      expect(reading.machineRead, true);
      expect(reading.cardNumber, '012345678');
      expect(reading.nin, 'CF90012345678A');
      expect(reading.birthDate, DateTime(1990, 5, 17));
      expect(reading.surname, 'NAKATO');
      expect(reading.givenName, 'AMINA GRACE');
    });

    test('repairs a letter misread as a digit', () {
      final clean = mrzBack();
      final misread = clean.replaceFirst('IDUGA012', 'IDUGAO12');
      expect(parseIdText(misread).cardNumber, '012345678');
    });

    test('rejects a number whose check digit is wrong', () {
      final lines = mrzBack().split('\n');
      final broken = lines.first.replaceRange(6, 7, '9');
      final reading = parseMrz([broken, lines[1], lines[2]]);
      expect(reading?.cardNumber, isNull);
    });

    test('the check digit matches the published ICAO example', () {
      expect(mrzCheckDigit('L898902C3'), 6);
      expect(mrzCheckDigit('740812'), 2);
    });

    test('leaves out what it cannot read', () {
      final reading = parseIdText('BLURRY TEXT');
      expect(reading.nin, isNull);
      expect(reading.birthDate, isNull);
    });
  });

  group('face position', () {
    const side = 1000.0;
    String? check(List<Rect> faces, {double? turn}) =>
        faceProblem(faces, width: side, height: side, turn: turn);
    final good = Rect.fromCenter(
      center: const Offset(500, 500),
      width: 500,
      height: 600,
    );

    test('a centred face looking ahead passes', () {
      expect(check([good], turn: 2), isNull);
    });

    test('no face, two faces, small, off-centre and turned are refused', () {
      expect(check([]), isNotNull);
      expect(check([good, good]), isNotNull);
      expect(
        check([
          Rect.fromCenter(
            center: const Offset(500, 500),
            width: 100,
            height: 120,
          ),
        ]),
        'Move closer',
      );
      expect(check([good.shift(const Offset(400, 0))]), isNotNull);
      expect(check([good], turn: 40), 'Look straight ahead');
    });
  });

  group('selfie check', () {
    Uint8List jpeg(img.Image photo) => img.encodeJpg(photo, quality: 95);
    img.Image filled(int shade) =>
        img.Image(width: 300, height: 300)
          ..clear(img.ColorRgb8(shade, shade, shade));

    test('a very dark photo is refused', () {
      expect(selfieProblem(jpeg(filled(15))), SelfieProblem.tooDark);
    });

    test('a bright photo with no detail is blurry', () {
      expect(selfieProblem(jpeg(filled(180))), SelfieProblem.blurry);
    });

    test('a bright detailed photo passes', () {
      final photo = filled(170);
      for (var x = 0; x < 300; x += 6) {
        img.drawLine(
          photo,
          x1: x,
          y1: 0,
          x2: x,
          y2: 299,
          color: img.ColorRgb8(40, 40, 40),
        );
      }
      expect(selfieProblem(jpeg(photo)), isNull);
    });
  });

  testWidgets('choosing an answer moves to the next question', (tester) async {
    final state = stateWith((request) async => http.Response('{}', 200));
    await tester.pumpWidget(
      MaterialApp(home: CreditQuestionsScreen(appState: state)),
    );
    await tester.pump(const Duration(milliseconds: 500));
    expect(
      find.text('How long have you lived at your current residence?'),
      findsOneWidget,
    );
    await tester.tap(find.text('2 - 4 years'));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(const Duration(milliseconds: 500));
    expect(
      find.text('Who owns the house or building where you live?'),
      findsOneWidget,
    );
  });

  testWidgets('get started moves through three slides to the phone number', (
    tester,
  ) async {
    final router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const GetStartedScreen()),
        GoRoute(path: '/auth/login', builder: (_, _) => const Text('phone')),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 150));
      }
    }

    await settle();
    expect(find.text('Money when you need it'), findsOneWidget);
    await tester.tap(find.text('Next'));
    await settle();
    expect(find.text('Straight to your Mobile Money'), findsOneWidget);
    await tester.tap(find.text('Next'));
    await settle();
    expect(find.text('See every shilling first'), findsOneWidget);
    await tester.tap(find.text('Get Started'));
    await settle();
    expect(find.text('phone'), findsOneWidget);
  });

  testWidgets('slides move on by themselves and stop at the last', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: GetStartedScreen()));
    Future<void> wait() async {
      await tester.pump(const Duration(milliseconds: 4700));
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await wait();
    expect(find.text('Straight to your Mobile Money'), findsOneWidget);
    await wait();
    expect(find.text('See every shilling first'), findsOneWidget);
    await wait();
    expect(find.text('Get Started'), findsOneWidget);
    expect(find.text('See every shilling first'), findsOneWidget);
  });

  testWidgets('a denied location still reaches home, once', (tester) async {
    final state = stateWith((request) async => http.Response('[]', 200));
    state.api.token = 'test-session-token';
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              WelcomeScreen(appState: state, locate: () async => null),
        ),
        GoRoute(path: '/dashboard/home', builder: (_, _) => const Text('home')),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
    expect(find.text('Phone registered'), findsOneWidget);
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Location permission'), findsOneWidget);
    await tester.tap(find.text('Allow'));
    await tester.pumpAndSettle();
    expect(find.text('home'), findsOneWidget);
    expect(await state.welcomeSeen, true);
  });

  testWidgets('home works before any account setup', (tester) async {
    final state = stateWith(
      (request) async => http.Response(
        jsonEncode([
          {'max_amount': '2000000'},
        ]),
        200,
      ),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: HomeScreen(appState: state)),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Get started'), findsOneWidget);
    expect(find.text('UGX 2,000,000'), findsOneWidget);
    expect(find.text('Borrow up to'), findsOneWidget);
    expect(find.text('Start now'), findsOneWidget);
  });

  testWidgets('the invite code is the friend\'s phone number, added from the card', (
    tester,
  ) async {
    final state = stateWith((request) async => http.Response('{"pin_set":false}', 200));
    await tester.pumpWidget(
      MaterialApp(
        home: PhoneSignInScreen(appState: state, phoneAuthentication: RecordingPhone()),
      ),
    );
    await tester.tap(find.text('Have a referral code?'));
    await tester.pumpAndSettle();
    expect(find.text('Who invited you?'), findsOneWidget);
    final field = find.byKey(const ValueKey('referral-number'));
    // Letters are not an invite code: the server only knows friends by their number.
    await tester.enterText(field, 'RUTH256');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.textContaining('phone number of the friend'), findsWidgets);
    expect(state.referralCode, isEmpty);
    await tester.enterText(field, '0772 123 456');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(state.referralCode, '0772123456');
    expect(find.text('Invited by 0772 123 456'), findsOneWidget);
  });
}
