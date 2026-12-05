import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../flow/verify_flow.dart';
import '../screens/about/family_contact_screen.dart';
import '../screens/verify/id_details_screen.dart';
import '../screens/verify/payout_address_screens.dart';
import 'api_errors.dart';
import 'backend.dart';
import 'credit_api.dart';

/// The ID check against the API: documents, NIN details, profile, submission.
class ApiVerifyGateway implements VerifyGateway {
  ApiVerifyGateway(this.backend);

  final Backend backend;
  HomeAddress? _address;

  @override
  Future<IdDetails?> uploadIdPhoto(String side, File photo) async {
    await _upload(side == 'front' ? 'id_front' : 'id_back', photo);
    return null;
  }

  @override
  Future<RegistryResult> checkRegistry(IdDetails details) async {
    final dob = details.dateOfBirth;
    try {
      await backend.api.request(
        'PUT',
        '/v1/me/identity',
        idempotent: true,
        body: {
          'nin': details.nin.trim().toUpperCase(),
          'card_number': details.cardNumber.trim(),
          if (dob != null)
            'date_of_birth':
                '${dob.year.toString().padLeft(4, '0')}-${dob.month.toString().padLeft(2, '0')}-${dob.day.toString().padLeft(2, '0')}',
        },
      );
      return RegistryResult.matched;
    } on ApiException catch (e) {
      if (e.status != null && e.status! >= 500) return RegistryResult.unavailable;
      return RegistryResult.notMatched;
    }
  }

  @override
  Future<void> uploadSelfie(File selfie) => _upload('selfie', selfie);

  @override
  Future<void> submitProfile({required HomeAddress address}) async => _address = address;

  @override
  Future<void> submitForReview({
    required IdDetails details,
    required String phone,
    required Map<String, String> answers,
    required FamilyContact contact,
  }) async {
    final a = _address;
    final name = [details.givenName, details.otherNames, details.surname]
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty)
        .map((s) => s
            .split(RegExp(r'\s+'))
            .map((w) => w[0].toUpperCase() + w.substring(1).toLowerCase())
            .join(' '))
        .join(' ');
    final employment = answers['employment'] ?? '';
    await backend.api.request(
      'POST',
      '/v1/me/onboarding',
      idempotent: true,
      body: {
        'full_name': name,
        'mobile_money_number': phone,
        'consents': {
          'privacy_notice': true,
          'credit_reference_check': true,
          'accurate_information': true,
          'identity_verification': true,
          'marketing': false,
        },
        'profile': {
          'nationality': 'Ugandan',
          'district': a?.district ?? '',
          'address': [a?.village, a?.subCounty, a?.county]
              .whereType<String>()
              .where((s) => s.trim().isNotEmpty)
              .join(', '),
          'employment_status': _employmentStatus(employment),
          'occupation': answers['industry'] ?? employment,
          'employer': null,
          'income_source': _incomeSource(employment),
          'monthly_income': _incomeFloor(answers['income']),
          if (details.gender != null) 'gender': details.gender!.name,
          if (a != null && a.pinned) ...{
            'home_latitude': a.latitude,
            'home_longitude': a.longitude,
          },
        },
      },
    );
    await backend.api.request(
      'PUT',
      '/v1/me/credit-profile',
      idempotent: true,
      body: creditProfile(answers, contact),
    );
    await backend.api.request('POST', '/v1/me/identity/submission', idempotent: true);
    await backend.refreshMe();
  }

  @override
  Future<bool> identityDecision() async {
    while (true) {
      try {
        var view = await backend.api.request('GET', '/v1/me/identity') as Map<String, dynamic>;
        if (view['status'] == 'pending') {
          // Only while pending: a no-op for most borrowers, a re-check for an
          // allowlisted test number. Never sent for a rejected ID (it would resubmit it).
          view = await backend.api.request('POST', '/v1/me/identity/submission',
              idempotent: true) as Map<String, dynamic>;
        }
        final status = view['status'];
        if (status == 'verified') return true;
        if (status == 'rejected') return false;
      } on ApiException {
        // Offline for a moment; keep waiting.
      }
      await Future<void>.delayed(const Duration(seconds: 20));
    }
  }

  Future<void> _upload(String kind, File file) async {
    final req = http.MultipartRequest('POST', backend.api.uri('/v1/me/identity/documents'))
      ..headers['Authorization'] = 'Bearer ${backend.api.token}'
      ..headers['Accept'] = 'application/json'
      ..fields['kind'] = kind
      ..files.add(await http.MultipartFile.fromPath('file', file.path));
    final res = await http.Response.fromStream(
      await backend.api.client.send(req).timeout(const Duration(seconds: 60)),
    );
    if (res.statusCode >= 400) {
      dynamic data;
      try {
        data = jsonDecode(res.body);
      } catch (_) {}
      throw ApiException(apiErrorMessage(res.statusCode, data), res.statusCode,
          data is Map ? data['error'] as String? : null);
    }
  }
}

String _employmentStatus(String answer) => switch (answer) {
      'Employed full-time' || 'Employed part-time' || 'Civil Servant' || 'National Service' =>
        'employed',
      'Self-employed' => 'self_employed',
      'Student' => 'student',
      'Unemployed' => 'unemployed',
      _ => 'other',
    };

String _incomeSource(String employment) => switch (employment) {
      'Employed full-time' || 'Employed part-time' || 'Civil Servant' || 'National Service' =>
        'salary',
      'Self-employed' => 'business',
      'Retired' => 'pension',
      _ => 'other',
    };

/// The lowest amount in the band the borrower chose, in whole UGX.
String _incomeFloor(String? band) => switch (band) {
      '350,001 - 700,000 UGX' => '350001',
      '700,001 - 1,000,000 UGX' => '700001',
      '1,000,001 - 2,000,000 UGX' => '1000001',
      'Above 2,000,000 UGX' => '2000001',
      _ => '0',
    };


/// The About-you answers (Q1-Q3) and family contact in the API's codes.
Map<String, dynamic> creditProfile(Map<String, String> a, FamilyContact contact) {
  String pick(String key, Map<String, String> codes) => codes[a[key]] ?? 'other';
  return {
    'residence_years': pick('years_at_home', const {
      'Less than 2 years': 'under_2',
      '2 - 4 years': '2_4',
      '4 - 6 years': '4_6',
      '6 - 8 years': '6_8',
      '8 - 10 years': '8_10',
      'More than 10 years': 'over_10',
    }),
    'home_owner': pick('home_owner', const {
      'Myself': 'self',
      'Family': 'family',
      'Landlord': 'landlord',
    }),
    'relationship_status': (a['relationship'] ?? '').toLowerCase(),
    'dependants': pick('dependants', const {'0': '0', '1–2': '1_2', '3–4': '3_4', '5+': '5_plus'}),
    'education': pick('education', const {
      'No formal education': 'none',
      'Primary': 'primary',
      'Secondary': 'secondary',
      'Vocational': 'vocational',
      'University': 'tertiary',
      'Postgraduate': 'postgraduate',
    }),
    'employment': pick('employment', const {
      'Employed full-time': 'full_time',
      'Employed part-time': 'part_time',
      'Self-employed': 'self_employed',
      'National Service': 'national_service',
      'Unemployed': 'unemployed',
      'Civil Servant': 'civil_servant',
      'Student': 'student',
      'Retired': 'retired',
    }),
    'industry': a['industry'] ?? 'Other',
    'pay_frequency': pick('pay_frequency', const {
      'Daily': 'daily',
      'Weekly': 'weekly',
      'Twice a month': 'twice_monthly',
      'Monthly': 'monthly',
    }),
    'income_band': pick('income', const {
      'Under 350,000 UGX': 'under_350k',
      '350,001 - 700,000 UGX': '350k_700k',
      '700,001 - 1,000,000 UGX': '700k_1m',
      '1,000,001 - 2,000,000 UGX': '1m_2m',
      'Above 2,000,000 UGX': 'over_2m',
    }),
    'borrowed_last_year': pick('borrowed', const {
      'Yes, but I paid it off': 'paid_off',
      'Yes, and I still owe money': 'still_owe',
      'No, but I borrowed before': 'no_but_before',
    }),
    'family_phone': contact.phone,
    'family_name': contact.fullName.trim(),
    'heard_from': pick('heard_from', const {
      'Facebook': 'facebook',
      'Instagram': 'instagram',
      'YouTube': 'youtube',
      'Family member': 'friend_family',
      'Other': 'other',
    }),
  };
}
