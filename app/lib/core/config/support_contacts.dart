/// How borrowers reach LendWise, and where the app is listed.
///
/// PLACEHOLDER VALUES. Replace every value marked PLACEHOLDER with the
/// approved, staffed contact details before release. Do not ship these.
abstract final class SupportContacts {
  /// PLACEHOLDER: the support phone line, in international format.
  static const phone = '+256700000000';

  /// PLACEHOLDER: the WhatsApp business number, digits only with country code.
  static const whatsapp = '256700000000';

  /// PLACEHOLDER: the support mailbox.
  static const email = 'support@example.com';

  /// PLACEHOLDER: when the support team answers.
  static const hours = 'Monday to Friday, 8am to 5pm';

  /// True while the values above are placeholders. Set to false once replaced.
  static const placeholder = true;

  static Uri get callUri => Uri(scheme: 'tel', path: phone);
  static Uri get whatsappUri => Uri.parse('https://wa.me/$whatsapp');
  static Uri emailUri([String subject = 'LendWise help']) =>
      Uri(scheme: 'mailto', path: email, query: 'subject=$subject');
}

abstract final class AppListing {
  /// PLACEHOLDER until the Play Store listing exists.
  static const androidPackage = 'com.lendwise.lendwise_mobile';

  static Uri get playStore => Uri.parse(
    'https://play.google.com/store/apps/details?id=$androidPackage',
  );
}
