import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/flow/onboarding_progress.dart';
import 'package:lendwise_mobile/flow/verify_flow.dart';
import 'package:lendwise_mobile/screens/about/family_contact_screen.dart';
import 'package:lendwise_mobile/screens/verify/id_details_screen.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('saves where onboarding stopped and restores it for the same borrower', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final p = OnboardingProgress();
    final v = VerifyFlow(DevVerifyGateway())
      ..details = IdDetails(surname: 'ATIM', givenName: 'RUTH', nin: 'CF93102102ABCD', gender: Gender.female)
      ..address.district = 'WAKISO'
      ..address.village = 'Kimwanyi';
    final answers = {'relationship': 'Single'};
    final contact = FamilyContact()
      ..phone = '0772000111'
      ..fullName = 'Joel Mugole';
    p
      ..reached('/verify/front')
      ..reached('/verify/details')
      ..reached('/verify/consent'); // going back keeps the furthest step
    await p.save(owner: '+256700000001', v: v, answers: answers, contact: contact);

    final again = OnboardingProgress();
    final v2 = VerifyFlow(DevVerifyGateway());
    final a2 = <String, String>{};
    final c2 = FamilyContact();
    final step = await again.restore(owner: '+256700000001', v: v2, answers: a2, contact: c2);
    expect(step, '/verify/details');
    expect(v2.details.surname, 'ATIM');
    expect(v2.details.nin, 'CF93102102ABCD');
    expect(v2.details.gender, Gender.female);
    expect(v2.address.district, 'WAKISO');
    expect(v2.address.village, 'Kimwanyi');
    expect(a2['relationship'], 'Single');
    expect(c2.fullName, 'Joel Mugole');

    expect(await OnboardingProgress().restore(owner: '+256700000777', v: VerifyFlow(DevVerifyGateway()),
        answers: {}, contact: FamilyContact()), isNull, reason: 'another borrower');
    await again.clear();
    expect(await OnboardingProgress().restore(owner: '+256700000001', v: v2, answers: a2, contact: c2), isNull);
  });
}
