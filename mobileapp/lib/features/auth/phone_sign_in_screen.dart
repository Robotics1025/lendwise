import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/phone_auth.dart';
import '../../providers/app_state.dart';
import 'sms_code.dart';

/// Sign-up and sign-in are the same: a phone number, then the code sent to it by SMS.
class PhoneSignInScreen extends StatefulWidget {
  final AppState appState;
  final PhoneAuthentication? phoneAuthentication;
  const PhoneSignInScreen({
    super.key,
    required this.appState,
    this.phoneAuthentication,
  });

  @override
  State<PhoneSignInScreen> createState() => _PhoneSignInScreenState();
}

class _PhoneSignInScreenState extends State<PhoneSignInScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  late final SmsCode _sms = SmsCode(
    phone: widget.phoneAuthentication ?? defaultPhoneAuthentication(),
    onSent: () {
      if (mounted) {
        setState(() {
          _busy = false;
          _codeSent = true;
        });
      }
    },
    onProof: _finish,
    onError: _fail,
  );
  bool _codeSent = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _fail(String message) {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = message;
    });
  }

  void _begin() => setState(() {
    _busy = true;
    _error = null;
  });

  void _send() {
    final number = internationalPhone(_phone.text);
    if (number == null) {
      return _fail('Enter your 9-digit mobile number, like 772-123-456.');
    }
    _begin();
    _sms.send(number);
  }

  Future<void> _finish(String idToken) async {
    try {
      await widget.appState.signInWithPhone(idToken);
      final seen = await widget.appState.welcomeSeen;
      if (mounted) context.go(seen ? '/dashboard/home' : '/auth/welcome');
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  @override
  Widget build(BuildContext context) => FormPage(
    centered: true,
    onBack: _codeSent ? () => setState(() => _codeSent = false) : null,
    children: [
      if (_codeSent) ...[
        SectionHeading(
          'Enter the code',
          centered: true,
          body: fakeSmsEnabled
              ? 'Test mode: no SMS was sent. Use $fakeSmsCode.'
              : 'We sent it by SMS to +256 ${_phone.text}.',
        ),
        PillField(
          controller: _code,
          hint: 'SMS code',
          keyboardType: TextInputType.number,
          maxLength: 6,
        ),
      ] else ...[
        const SectionHeading(
          'Enter your phone number',
          centered: true,
          body: 'We will send you a code by SMS to sign in or create your account.',
        ),
        UgandaPhoneField(controller: _phone, onDone: _send),
      ],
      ErrorLine(_error),
      const SizedBox(height: 24),
      PrimaryButton(
        label: _codeSent ? 'Continue' : 'NEXT',
        busy: _busy,
        onPressed: _codeSent
            ? () {
                _begin();
                _sms.confirm(_code.text.trim());
              }
            : _send,
      ),
    ],
  );
}
