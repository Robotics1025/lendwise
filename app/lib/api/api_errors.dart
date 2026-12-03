/// Plain borrower sentences for the API's error bodies.
///
/// Validation errors look like
/// `{"error":"invalid_request","detail":"...","fields":[{"field":"a.b","message":"..."}]}`;
/// domain errors like `{"error":"<code>","detail":"..."}`.
library;

const _byCode = {
  'nin_in_use': 'This NIN is already linked to another LendWise account. If it is yours, contact support.',
  'profile_locked': 'Your details are locked while we check them. Contact support if something needs changing.',
  'identity_locked': 'Your details are locked while we check them. Contact support if something needs changing.',
  'nin_gender_mismatch':
      'The NIN does not match the gender you chose. Check both and try again.',
  'duplicate_document':
      'You already sent this photo. Take a new photo instead.',
  'document_unreadable':
      'We could not read this photo. Take a new, clear photo in good light.',
  'image_too_small': 'This photo is too small to read. Take a new one close to the card, using the camera.',
  'unsupported_image':
      'That file is not a photo we can use. Try a JPEG or PNG.',
  'file_too_large': 'Choose a photo smaller than 5 MB.',
  'email_in_use': 'That email address is already used by another account.',
  'email_not_verified': 'Verify your email address first.',
  'invalid_pin': 'That PIN is not correct.',
  'pin_locked':
      'Too many wrong PINs. Wait a while, then try again or reset your PIN.',
  'invalid_or_expired_code': 'That code is wrong or has expired.',
  'too_many_codes': 'Too many codes were asked for on this number. Wait a little, then try again.',
  'sms_unavailable': "We couldn't send the SMS right now. Try again in a minute.",
  'phone_not_registered':
      'No LendWise account uses this number yet. Create an account first.',
  'amount_above_limit': 'That amount is above your borrowing limit.',
  'loan_in_progress': 'You already have a loan in progress.',
  'borrowing_frozen':
      'Borrowing is paused on your account. Contact support to find out more.',
  'account_disabled':
      'Your account is closed or paused. Contact support for help.',
  'identity_not_verified': 'We need to verify your ID before you can do this.',
  'identity_incomplete': 'Finish your ID details first.',
  'support_ticket_closed':
      'This conversation is closed. Start a new one if you still need help.',
  'support_ticket_limit': 'You have too many open conversations. Wait for a reply before starting another.',
  'data_request_open':
      'You already have a request like this open. We will reply to it soon.',
  'phone_not_verified': 'Please verify your phone number first. Loans are only sent to a verified number.',
  'payout_number_mismatch':
      'Your payout number must be the number you signed in with.',
  'unknown_district': 'Choose your district from the list.',
  'identity_mismatch':
      'That National ID number does not match the one on your account.',
  'term_not_allowed':
      'That repayment period is not offered for this loan. Choose another.',
  'term_too_short': 'That repayment period is too short for this amount. Choose a longer one.',
  'repayment_below_minimum':
      'The smallest payment is UGX 500, or pay the full balance.',
  'identity_not_submitted': 'Send your ID for checking first.',
  'assistant_rate_limited':
      'You are sending messages quickly. Wait a moment, then try again.',
  'invalid_phone_token':
      'Your phone check has expired. Sign in again with a new SMS code.',
  'authentication_required': 'Your session has ended. Sign in again.',
  'card_checkout_unavailable': 'Card payments are not available right now. Pay with Mobile Money instead.',
  'invalid_credentials': 'That email or password is not correct.',
  'invalid_or_expired_token': 'This link has expired or was already used.',
  'phone_not_configured':
      'Phone sign-in is not available right now. Try again later.',
};

/// The field's last part in words: `profile.home_address` -> "Home address".
String _fieldLabel(String field) {
  final last = field.split('.').last.replaceAll('_', ' ').trim();
  if (last.isEmpty) return '';
  return '${last[0].toUpperCase()}${last.substring(1)}';
}

/// A sentence for one entry of `fields`.
String _fieldMessage(Object? entry) {
  if (entry is! Map) return '';
  final message = entry['message'];
  final field = entry['field'];
  if (message is! String || message.trim().isEmpty) return '';
  final text = message.trim();
  if (field is! String || field.isEmpty) return text;
  final label = _fieldLabel(field);
  // A message that already names its field reads fine on its own.
  if (label.isEmpty || text.toLowerCase().contains(label.toLowerCase())) {
    return text;
  }
  return '$label: $text';
}

/// Per-field messages keyed by the API's dotted path, for screens that show them in place.
Map<String, String> apiFieldErrors(Object? body) {
  final fields = body is Map ? body['fields'] : null;
  if (fields is! List) return const {};
  return {
    for (final entry in fields)
      if (entry is Map &&
          entry['field'] is String &&
          entry['message'] is String)
        entry['field'] as String: entry['message'] as String,
  };
}

/// One message for a failed request with HTTP [status] and decoded JSON [body].
String apiErrorMessage(int status, Object? body) {
  final data = body is Map ? body : const {};
  final code = data['error'];
  final known = code is String ? _byCode[code] : null;
  if (known != null) return known;
  final fields = data['fields'];
  if (fields is List && fields.isNotEmpty) {
    final lines = fields.map(_fieldMessage).where((m) => m.isNotEmpty).toSet();
    if (lines.isNotEmpty) return lines.join('\n');
  }
  final detail = data['detail'];
  if (detail is String && detail.trim().isNotEmpty) return detail;
  return 'Request could not be completed ($status). Check your information and retry.';
}
