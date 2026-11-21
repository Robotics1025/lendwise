import 'dart:io';

import '../screens/verify/id_details_screen.dart';
import '../screens/verify/payout_address_screens.dart';

enum RegistryResult { matched, notMatched, unavailable }

/// What the ID check screens need from the backend.
abstract class VerifyGateway {
  /// Uploads an ID side ("front" or "back"); returns the details read from
  /// the front, when the service could read them.
  Future<IdDetails?> uploadIdPhoto(String side, File photo);

  Future<RegistryResult> checkRegistry(IdDetails details);

  Future<void> uploadSelfie(File selfie);

  Future<void> submitProfile({required HomeAddress address});

  /// Waits for the identity review; true when the ID is confirmed.
  Future<bool> identityDecision();
}

/// Used until the API client is connected.
class DevVerifyGateway implements VerifyGateway {
  @override
  Future<IdDetails?> uploadIdPhoto(String side, File photo) async => null;

  @override
  Future<RegistryResult> checkRegistry(IdDetails details) async {
    await Future<void>.delayed(const Duration(milliseconds: 1500));
    return RegistryResult.matched;
  }

  @override
  Future<void> uploadSelfie(File selfie) async {}

  @override
  Future<void> submitProfile({required HomeAddress address}) async {}

  @override
  Future<bool> identityDecision() async {
    await Future<void>.delayed(const Duration(seconds: 6));
    return true;
  }
}

/// Everything collected across K0–K8.
class VerifyFlow {
  VerifyFlow(this.gateway);

  final VerifyGateway gateway;
  File? front;
  File? back;
  File? selfie;
  IdDetails details = IdDetails();
  bool prefilled = false;
  final address = HomeAddress();

  /// Which side the review screen is showing.
  String reviewing = 'front';
}
