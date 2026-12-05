import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/features/dashboard/invite_screen.dart';

void main() {
  test('invite code is the local phone number', () {
    expect(inviteCode('+256772123456'), '0772123456');
  });

  test('invite code keeps only characters a referral code allows', () {
    expect(inviteCode('+44 20 7946'), '44207946');
  });

  test('invite message carries the code', () {
    expect(inviteMessage('0772123456'), contains('0772123456'));
  });
}
