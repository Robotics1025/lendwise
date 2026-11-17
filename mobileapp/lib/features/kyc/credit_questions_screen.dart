import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_native_contact_picker/flutter_native_contact_picker.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/validation/form_rules.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../auth/sms_code.dart';

enum _Kind { choice, text, search, contact }

class _Question {
  final String key;
  final String title;
  final String? body;
  final _Kind kind;
  final List<(String, String)> options;
  final String hint;
  final bool optional;
  const _Question(
    this.key,
    this.title, {
    this.body,
    this.kind = _Kind.choice,
    this.options = const [],
    this.hint = '',
    this.optional = false,
  });
}

const _years = [
  ('under_2', 'Less than 2 years'),
  ('2_4', '2 - 4 years'),
  ('4_6', '4 - 6 years'),
  ('6_8', '6 - 8 years'),
  ('8_10', '8 - 10 years'),
  ('over_10', 'More than 10 years'),
];

const _industries = [
  'Agriculture',
  'Banking and Finance',
  'Construction',
  'Education',
  'Energy',
  'Government',
  'Health',
  'Hospitality',
  'Information Technology',
  'Law Enforcement',
  'Legal',
  'Logistics',
  'Manufacturing',
  'Media and Communications',
  'Mining',
  'Oil & Gas',
  'Other Community Services',
  'Retail and Trade',
  'Transport',
  'Other',
];

const _education = [
  'none: No formal education',
  'primary: I completed primary school',
  'secondary: I completed secondary school',
  'vocational: I completed a vocational course',
  'tertiary: I completed University or Tertiary Institution',
  'postgraduate: I completed a postgraduate degree',
];

const _questions = [
  _Question(
    'residence_years',
    'How long have you lived at your current residence?',
    options: _years,
  ),
  _Question(
    'home_owner',
    'Who owns the house or building where you live?',
    options: [
      ('self', 'You'),
      ('family', 'Family'),
      ('landlord', 'Landlord'),
      ('other', 'Other'),
    ],
  ),
  _Question(
    'relationship_status',
    'What is your relationship status?',
    options: [
      ('single', 'Single'),
      ('married', 'Married'),
      ('divorced', 'Divorced'),
      ('widowed', 'Widowed'),
    ],
  ),
  _Question(
    'dependants',
    'How many people do you currently support financially?',
    options: [
      ('0', '0'),
      ('1', '1'),
      ('2', '2'),
      ('3', '3'),
      ('4', '4'),
      ('5_plus', '5 or more'),
    ],
  ),
  _Question(
    'in_school',
    'Are you currently enrolled in school?',
    options: [
      ('full_time', 'Yes - full-time'),
      ('part_time', 'Yes - part-time'),
      ('no', 'No'),
    ],
  ),
  _Question(
    'education',
    'What is your education level?',
    kind: _Kind.search,
    hint: 'Select education level',
  ),
  _Question(
    'employment',
    'What is your employment status?',
    body:
        'If you have more than one job, select the one with the higher income.',
    options: [
      ('full_time', 'Employed full-time'),
      ('part_time', 'Employed part-time'),
      ('self_employed', 'Self-employed'),
      ('national_service', 'National Service'),
      ('unemployed', 'Unemployed'),
      ('civil_servant', 'Civil Servant'),
      ('student', 'Student'),
      ('retired', 'Retired'),
    ],
  ),
  _Question(
    'job_role',
    'What is your job role?',
    kind: _Kind.text,
    hint: "I'm a ...",
  ),
  _Question(
    'industry',
    'What industry do you work in?',
    kind: _Kind.search,
    hint: 'Select an industry',
  ),
  _Question(
    'job_years',
    'How long have you worked at your current job?',
    options: _years,
  ),
  _Question(
    'pay_frequency',
    'How often do you get paid?',
    options: [
      ('daily', 'Daily'),
      ('weekly', 'Weekly'),
      ('twice_monthly', 'Twice a month'),
      ('monthly', 'Monthly'),
    ],
  ),
  _Question(
    'income_band',
    'How much do you earn every month?',
    options: [
      ('under_350k', 'Under 350,000 UGX'),
      ('350k_700k', '350,001 - 700,000 UGX'),
      ('700k_1m', '700,001 - 1,000,000 UGX'),
      ('1m_2m', '1,000,001 - 2,000,000 UGX'),
      ('over_2m', 'Above 2,000,000 UGX'),
    ],
  ),
  _Question(
    'other_income',
    'If you have any other sources of income, please describe them',
    kind: _Kind.text,
    hint: 'Type other source of income',
    optional: true,
  ),
  _Question(
    'borrowed_last_year',
    'Did you borrow money in the last 12 months?',
    options: [
      ('no_but_before', 'No, but I borrowed before'),
      ('paid_off', 'Yes, but I paid it off'),
      ('still_owe', 'Yes, and I still owe money'),
      ('never', 'No'),
    ],
  ),
  _Question(
    'family',
    'Family contact',
    body: 'Please provide the phone number of a close family member (parents, siblings, child, etc.). Let them know you named them.',
    kind: _Kind.contact,
  ),
  _Question(
    'family_relationship',
    'What is your relationship with this contact?',
    options: [
      ('parent', 'Parent'),
      ('spouse', 'Spouse'),
      ('child', 'Child'),
      ('sibling', 'Sibling'),
    ],
  ),
  _Question(
    'reference',
    'Reference contact',
    body: 'Please provide the phone number of someone else who knows you. Let them know you named them.',
    kind: _Kind.contact,
  ),
  _Question(
    'reference_relationship',
    'What is your relationship with this contact?',
    options: [
      ('friend', 'Friend'),
      ('coworker', 'Co-worker'),
      ('mentor', 'Mentor or pastor'),
      ('spouse', 'Husband or wife'),
      ('family', 'Family member'),
      ('other', 'Other'),
    ],
  ),
  _Question(
    'email',
    "What's your email?",
    kind: _Kind.text,
    hint: 'Email address (optional)',
    optional: true,
  ),
  _Question(
    'heard_from',
    'How did you hear about us?',
    options: [
      ('friend_family', 'Friend/Family'),
      ('x', 'X (formerly twitter)'),
      ('instagram', 'Instagram'),
      ('tiktok', 'TikTok'),
      ('youtube', 'YouTube'),
      ('facebook', 'Facebook'),
      ('ads', 'Online advertising'),
      ('other', 'Other'),
    ],
  ),
];

/// One question per screen. Answers are self-declared and go to staff; nothing scores them.
class CreditQuestionsScreen extends StatefulWidget {
  final AppState appState;
  const CreditQuestionsScreen({super.key, required this.appState});

  @override
  State<CreditQuestionsScreen> createState() => _CreditQuestionsScreenState();
}

class _CreditQuestionsScreenState extends State<CreditQuestionsScreen> {
  final _answers = <String, String>{};
  final _field = TextEditingController();
  final _phone = TextEditingController();
  int _step = 0;
  bool _saving = false;
  String? _error;

  _Question get _question => _questions[_step];

  @override
  void dispose() {
    _field.dispose();
    _phone.dispose();
    super.dispose();
  }

  void _showStep(int step) {
    final question = _questions[step];
    _field.text = question.kind == _Kind.contact
        ? _answers['${question.key}_name'] ?? ''
        : _answers[question.key] ?? '';
    final saved = _answers['${question.key}_phone'];
    _phone.text = saved == null ? '' : '0${saved.substring(4)}';
    setState(() {
      _step = step;
      _error = null;
    });
  }

  void _back() {
    if (_step > 0) {
      _showStep(_step - 1);
    } else {
      context.go('/dashboard/home');
    }
  }

  void _advance() {
    if (_step < _questions.length - 1) {
      _showStep(_step + 1);
    } else {
      _save();
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final state = widget.appState;
      await state.api.request(
        'PUT',
        '/v1/me/credit-profile',
        body: Map<String, dynamic>.from(_answers),
      );
      await state.refreshAccount();
      if (mounted) context.go('/kyc/documents');
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = error.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = 'Check your connection and try again.';
        });
      }
    }
  }

  /// Longest answer each text question takes, matching the backend.
  static const _maxLength = {
    'job_role': 100,
    'other_income': 300,
    'email': 254,
  };
  static const _contactNameMax = 100;

  /// The problem with what is typed in the text field, shown under it.
  String? get _textProblem {
    final question = _question;
    if (question.kind != _Kind.text) return null;
    if (question.key == 'email') return emailProblem(_field.text);
    return lengthProblem(
      _field.text,
      min: 2,
      max: _maxLength[question.key] ?? 100,
    );
  }

  /// The problem with the contact number, shown under it.
  String? get _contactProblem {
    final question = _question;
    if (question.kind != _Kind.contact) return null;
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    final number = internationalPhone(_phone.text);
    if (number == null) {
      return digits.length >= 10 ? ugandaNumberHint : null;
    }
    final own = internationalPhone(widget.appState.phoneNumber);
    if (number == own) return "Use someone else's number, not your own.";
    final other = question.key == 'family' ? 'reference' : 'family';
    if (_answers['${other}_phone'] == number) {
      return 'Use a different number from your $other contact.';
    }
    return null;
  }

  /// Why Next is disabled, or null when the step can be left.
  String? get _reason {
    final question = _question;
    if (_textProblem != null) return 'Check your answer.';
    if (question.optional) return null;
    return switch (question.kind) {
      _Kind.contact when internationalPhone(_phone.text) == null =>
        "Enter your contact's phone number.",
      _Kind.contact when _contactProblem != null => 'Check the phone number.',
      _Kind.contact when _field.text.trim().length < 2 =>
        "Enter your contact's full name.",
      _Kind.search when _answers[question.key] == null =>
        'Choose one to continue.',
      _Kind.text when _field.text.trim().length < 2 =>
        'Type at least 2 characters.',
      _ => null,
    };
  }

  bool get _canContinue => _reason == null;

  void _next() {
    final question = _question;
    if (question.kind == _Kind.contact) {
      // Stored as +2567XXXXXXXX, so the two contacts and the borrower's own compare exactly.
      _answers['${question.key}_phone'] = internationalPhone(_phone.text)!;
      _answers['${question.key}_name'] = _field.text.trim();
    } else if (question.kind == _Kind.text) {
      final text = _field.text.trim();
      if (text.isEmpty) {
        _answers.remove(question.key);
      } else {
        _answers[question.key] = text;
      }
    }
    _advance();
  }

  Future<void> _pick() async {
    final question = _question;
    final options = question.key == 'education'
        ? [
            for (final item in _education)
              (item.split(': ').first, item.split(': ').last),
          ]
        : [for (final item in _industries) (item, item)];
    final picked = await showBlurSheet<String>(
      context,
      builder: (sheet) => SizedBox(
        height: MediaQuery.sizeOf(sheet).height * 0.72,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              question.hint,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 20,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            for (final (value, label) in options)
              ListTile(
                contentPadding: EdgeInsets.zero,
                textColor: context.lw.text,
                title: Text(label),
                onTap: () => Navigator.of(sheet).pop(value),
              ),
          ],
        ),
      ),
    );
    if (picked != null) setState(() => _answers[question.key] = picked);
  }

  /// Opens the phone's own picker: the app sees only the one contact chosen, not the list.
  Future<void> _pickContact() async {
    try {
      final contact = await FlutterNativeContactPicker().selectPhoneNumber();
      if (contact == null || !mounted) return;
      final number = localFromContact(contact.selectedPhoneNumber ?? '');
      setState(() {
        _error = number == null
            ? 'That contact has no Uganda mobile number. Choose another.'
            : null;
        if (number != null) {
          _phone.text = number;
          final name = contact.fullName ?? '';
          _field.text = name.length > _contactNameMax
              ? name.substring(0, _contactNameMax)
              : name;
        }
      });
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              _error = 'Could not open your contacts. Type the number instead.',
        );
      }
    }
  }

  Widget _heading(_Question question) => Padding(
    padding: const EdgeInsets.only(bottom: 18),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          question.title,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 25,
            fontWeight: FontWeight.w700,
          ),
        ),
        if (question.body != null) ...[
          const SizedBox(height: 8),
          Text(
            question.body!,
            style: TextStyle(color: context.lw.textMuted, fontSize: 16),
          ),
        ],
      ],
    ),
  );

  Widget _choices(_Question question) => ListView(
    reverse: true,
    children: [
      for (final (value, label) in question.options.reversed)
        Column(
          children: [
            Divider(height: 1, color: context.lw.surfaceRaised),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                label,
                style: TextStyle(color: context.lw.text, fontSize: 17),
              ),
              trailing: Icon(
                _answers[question.key] == value
                    ? LucideIcons400.circleDot
                    : LucideIcons400.circle,
                color: context.lw.text,
              ),
              onTap: () {
                setState(() => _answers[question.key] = value);
                Future<void>.delayed(const Duration(milliseconds: 180), () {
                  if (mounted && _question == question) _advance();
                });
              },
            ),
          ],
        ),
      _heading(question),
    ],
  );

  Widget _box(
    TextEditingController controller,
    String label, {
    TextInputType? type,
    int? maxLength,
    String? errorText,
    List<TextInputFormatter>? formatters,
    Key? key,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 14),
    child: TextField(
      key: key,
      controller: controller,
      keyboardType: type,
      maxLength: maxLength,
      inputFormatters: formatters,
      onChanged: (_) => setState(() => _error = null),
      style: TextStyle(color: context.lw.text, fontSize: 17),
      decoration: InputDecoration(
        labelText: label,
        errorText: errorText,
        errorMaxLines: 3,
        counterText: '',
        filled: false,
        labelStyle: TextStyle(color: context.lw.textMuted),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 16,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: context.lw.textMuted),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: context.lwPrimary, width: 1.5),
        ),
      ),
    ),
  );

  Widget _form(_Question question) {
    final picked = _answers[question.key];
    return ListView(
      children: [
        _heading(question),
        switch (question.kind) {
          _Kind.search => InkWell(
            onTap: _pick,
            child: InputDecorator(
              decoration: InputDecoration(
                filled: false,
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: BorderSide(color: context.lw.textMuted),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      picked == null
                          ? question.hint
                          : (question.key == 'education'
                                ? _education
                                      .firstWhere(
                                        (e) => e.startsWith('$picked:'),
                                      )
                                      .split(': ')
                                      .last
                                : picked),
                      style: TextStyle(color: context.lw.text, fontSize: 16),
                    ),
                  ),
                  Icon(LucideIcons400.chevronDown, color: context.lw.text),
                ],
              ),
            ),
          ),
          _Kind.contact => Column(
            children: [
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: PressScale(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(54),
                      foregroundColor: context.lw.brandGreenText,
                      side: BorderSide(color: context.lw.brandMint),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    onPressed: _pickContact,
                    icon: const Icon(LucideIcons400.contact),
                    label: const Text('Select from contacts'),
                  ),
                ),
              ),
              _box(
                _phone,
                'Phone number',
                key: const ValueKey('contact-phone'),
                type: TextInputType.phone,
                formatters: [UgandaNumberFormatter()],
                errorText: _contactProblem,
              ),
              _box(
                _field,
                "Contact's full name",
                key: const ValueKey('contact-name'),
                maxLength: _contactNameMax,
              ),
            ],
          ),
          _ => _box(
            _field,
            question.hint,
            key: ValueKey('text-${question.key}'),
            type: question.key == 'email'
                ? TextInputType.emailAddress
                : TextInputType.text,
            maxLength: question.key == 'email'
                ? _maxLength['email']
                // Room past the limit, so a long paste is explained rather than cut.
                : (_maxLength[question.key] ?? 100) + 20,
            errorText: _textProblem,
          ),
        },
        ErrorLine(_error),
        const SizedBox(height: 14),
        PrimaryButton(
          label: question.optional && _field.text.trim().isEmpty
              ? 'Skip'
              : 'Next',
          onPressed: _canContinue ? _next : null,
          disabledReason: _reason,
        ),
      ],
    );
  }

  Widget _setup() => Scaffold(
    backgroundColor: context.lw.surfaceRaised,
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(22),
        child: Column(
          children: [
            const SizedBox(height: 50),
            Text(
              'Setting up your account…',
              style: TextStyle(
                color: context.lw.text,
                fontSize: 24,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'DO NOT CLOSE THIS PAGE',
              style: TextStyle(color: context.lw.textMuted),
            ),
            const SizedBox(height: 28),
            CircularProgressIndicator(color: context.lwPrimary),
            const Spacer(),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(
                color: context.lw.surface,
                borderRadius: BorderRadius.circular(22),
                boxShadow: softShadow(context),
              ),
              child: Column(
                children: [
                  Icon(
                    LucideIcons400.trendingUp,
                    size: 80,
                    color: context.lw.brandGreenText,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'SMART TIP',
                    style: TextStyle(
                      color: context.lw.brandGreenText,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Pay back on time to help raise your limit',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: context.lw.text, fontSize: 17),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 40),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    if (_saving) return _setup();
    final question = _question;
    return Scaffold(
      backgroundColor: context.lw.surface,
      appBar: AppBar(
        backgroundColor: context.lw.surface,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        leading: IconButton(
          tooltip: 'Back',
          icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
          onPressed: _back,
        ),
        actions: [
          TextButton(
            onPressed: () => context.push('/profile/help'),
            child: Text(
              'Help',
              style: TextStyle(color: context.lw.brandGreenText),
            ),
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 22),
            child: GlowProgress(value: (_step + 1) / _questions.length),
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: Appear(
            key: ValueKey(_step),
            child: question.kind == _Kind.choice
                ? _choices(question)
                : _form(question),
          ),
        ),
      ),
    );
  }
}
