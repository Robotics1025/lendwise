import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../screens/about/family_contact_screen.dart';
import '../screens/verify/id_details_screen.dart';
import 'verify_flow.dart';

/// The onboarding screens, in order. Progress is remembered as the furthest one reached.
const onboardingSteps = [
  '/verify/consent',
  '/verify/tips',
  '/verify/front',
  '/verify/back',
  '/verify/details',
  '/verify/selfie',
  '/verify/payout',
  '/verify/address',
  '/verify/done',
  '/about',
  '/about/2',
  '/about/3',
  '/about/family',
];

/// Keeps a borrower's unfinished ID check and About-you answers on the phone,
/// encrypted (it holds the NIN), so leaving or closing the app loses nothing.
class OnboardingProgress {
  OnboardingProgress({FlutterSecureStorage? store}) : _store = store ?? const FlutterSecureStorage();

  final FlutterSecureStorage _store;
  static const _key = 'lw.onboarding';

  /// The step to come back to, once restored or reached.
  String? step;

  /// Whose progress [step] is (their sign-in number).
  String? owner;

  /// Notes that [path] was reached; keeps the furthest step.
  void reached(String path) {
    final i = onboardingSteps.indexOf(path);
    if (i < 0) return;
    final j = step == null ? -1 : onboardingSteps.indexOf(step!);
    if (i > j) step = path;
  }

  Future<void> save({
    required String owner,
    required VerifyFlow v,
    required Map<String, String> answers,
    required FamilyContact contact,
  }) async {
    if (step == null) return;
    this.owner = owner;
    final d = v.details;
    final data = {
      'owner': owner,
      'step': step,
      'details': {
        'surname': d.surname,
        'givenName': d.givenName,
        'otherNames': d.otherNames,
        'dateOfBirth': d.dateOfBirth?.toIso8601String(),
        'gender': d.gender?.name,
        'nin': d.nin,
        'cardNumber': d.cardNumber,
      },
      'prefilled': v.prefilled,
      'photos': {'front': v.front?.path, 'back': v.back?.path, 'selfie': v.selfie?.path},
      'address': {
        'district': v.address.district,
        'county': v.address.county,
        'subCounty': v.address.subCounty,
        'village': v.address.village,
        'latitude': v.address.latitude,
        'longitude': v.address.longitude,
        'accuracy': v.address.accuracy,
      },
      'answers': answers,
      'contact': {'label': contact.label, 'phone': contact.phone, 'fullName': contact.fullName},
    };
    try {
      await _store.write(key: _key, value: jsonEncode(data));
    } catch (_) {}
  }

  /// Loads saved progress for [owner] into the flow; returns the step to resume, if any.
  Future<String?> restore({
    required String owner,
    required VerifyFlow v,
    required Map<String, String> answers,
    required FamilyContact contact,
  }) async {
    Map<String, dynamic> data;
    try {
      final raw = await _store.read(key: _key);
      if (raw == null) return null;
      data = jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
    this.owner = owner;
    if (data['owner'] != owner) return null;
    final d = (data['details'] as Map?) ?? const {};
    v.details = IdDetails(
      surname: '${d['surname'] ?? ''}',
      givenName: '${d['givenName'] ?? ''}',
      otherNames: '${d['otherNames'] ?? ''}',
      dateOfBirth: DateTime.tryParse('${d['dateOfBirth']}'),
      gender: switch (d['gender']) { 'female' => Gender.female, 'male' => Gender.male, _ => null },
      nin: '${d['nin'] ?? ''}',
      cardNumber: '${d['cardNumber'] ?? ''}',
    );
    v.prefilled = data['prefilled'] == true;
    File? file(Object? p) => p is String && File(p).existsSync() ? File(p) : null;
    final photos = (data['photos'] as Map?) ?? const {};
    v.front = file(photos['front']);
    v.back = file(photos['back']);
    v.selfie = file(photos['selfie']);
    final a = (data['address'] as Map?) ?? const {};
    v.address
      ..district = a['district'] as String?
      ..county = a['county'] as String?
      ..subCounty = a['subCounty'] as String?
      ..village = '${a['village'] ?? ''}'
      ..latitude = (a['latitude'] as num?)?.toDouble()
      ..longitude = (a['longitude'] as num?)?.toDouble()
      ..accuracy = (a['accuracy'] as num?)?.toDouble();
    answers
      ..clear()
      ..addAll({for (final e in ((data['answers'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'});
    final c = (data['contact'] as Map?) ?? const {};
    contact
      ..label = '${c['label'] ?? ''}'
      ..phone = '${c['phone'] ?? ''}'
      ..fullName = '${c['fullName'] ?? ''}';
    step = data['step'] as String?;
    return step;
  }

  Future<void> clear() async {
    step = null;
    try {
      await _store.delete(key: _key);
    } catch (_) {}
  }
}
