import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import '../../core/validation/form_rules.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/api_errors.dart';
import '../../data/mobile_money.dart';
import '../dashboard/legal_screen.dart';
import 'face_capture_screen.dart';
import 'home_address_form.dart';
import 'id_reader.dart';
import 'selfie_quality.dart';
import '../../data/credit_api.dart';
import '../../data/admin_units.dart';
import '../../providers/app_state.dart';

const _maxPhotoBytes = 5 * 1024 * 1024;

/// Plain words for why the server refused a photo.
String uploadErrorMessage(Object? body) {
  final data = body is Map ? body : const {};
  if (data['error'] == null && data['detail'] is! String) {
    return 'Upload failed. Please try again.';
  }
  return apiErrorMessage(400, data);
}

/// Why a photo of the ID cannot be used, before it is sent.
String idPhotoProblemMessage(SelfieProblem problem) => switch (problem) {
  SelfieProblem.tooDark =>
    'This photo is too dark to read. Take it again in good light.',
  SelfieProblem.blurry =>
    'This photo is blurry. Hold the phone steady and take it again.',
  SelfieProblem.noFace => 'Take a clear photo of the whole card.',
};

/// Account setup: both sides of the ID, its details, the borrower's profile and consents.
class IdentitySubmissionScreen extends StatefulWidget {
  final AppState appState;

  /// Finds the phone's place for "Use my current location"; faked in tests.
  final AddressLocator addressLocator;

  /// Reads the district / county / sub county / parish lists; faked in tests.
  final Future<AdminUnits> Function()? loadAdminUnits;
  const IdentitySubmissionScreen({
    super.key,
    required this.appState,
    this.addressLocator = const DeviceAddressLocator(),
    this.loadAdminUnits,
  });
  @override
  State<IdentitySubmissionScreen> createState() =>
      _IdentitySubmissionScreenState();
}

class _IdentitySubmissionScreenState extends State<IdentitySubmissionScreen> {
  final _nin = TextEditingController();
  final _card = TextEditingController();
  final _surname = TextEditingController();
  final _given = TextEditingController();
  final _other = TextEditingController();
  HomeAddressController? _homeController;
  int? _birthMonth;
  int? _birthDay;
  int? _birthYear;
  ({XFile photo, SelfieProblem problem})? _retry;
  final _uploaded = <String>{};
  final _text = <String, TextEditingController>{
    for (final key in ['money']) key: TextEditingController(),
  };
  String? _gender;
  IdReading? _reading;

  /// Separate consents, each sent as its own flag.
  final _consents = <String, bool>{
    'privacy_notice': false,
    'credit_reference_check': false,
    'identity_verification': false,
    'accurate_information': false,
  };
  bool _verifying = false;
  int _setup = 0;
  bool _busy = true;
  bool _loading = true;
  bool _detailsDone = false;
  bool _rejectionSeen = false;
  bool _readFromId = false;
  String? _error;
  String _status = 'not_started';
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    final login = widget.appState.phoneNumber;
    _text['money']!.text = login.isEmpty ? '' : displayMsisdn(login);
    _run(_load).whenComplete(() {
      if (mounted) setState(() => _loading = false);
    });
    _poll = Timer.periodic(const Duration(seconds: 20), (_) {
      if (_status == 'pending' && !_busy) _load();
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _nin.dispose();
    _card.dispose();
    for (final controller in [_surname, _given, _other]) {
      controller.dispose();
    }
    for (final controller in _text.values) {
      controller.dispose();
    }
    _homeController?.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _load() async {
    final data = await widget.appState.api.request('GET', '/v1/me/identity');
    if (!mounted) return;
    final status = data['status'] as String;
    setState(() {
      _status = status;
      _uploaded
        ..clear()
        ..addAll(
          (data['documents'] as List).map(
            (document) => document['kind'] as String,
          ),
        );
    });
    if (status == 'verified') {
      await widget.appState.refreshAccount();
      if (mounted) context.go('/dashboard/home');
    }
  }

  Future<void> _pick(String kind, ImageSource source) => _run(() async {
    final photo = await ImagePicker().pickImage(
      source: source,
      imageQuality: 85,
      maxWidth: 2400,
    );
    if (photo == null) return;
    final id = kind == 'id_front' || kind == 'id_back';
    if (id) {
      final problem = await compute(selfieProblem, await photo.readAsBytes());
      if (problem != null) throw ApiException(idPhotoProblemMessage(problem));
    }
    await _upload(kind, photo);
    if (id) await _prefillFrom(photo);
  });

  /// Fills the details from the ID. Numbers confirmed by a check digit replace earlier guesses;
  /// otherwise only empty fields are filled. The borrower checks them on each step.
  Future<void> _prefillFrom(XFile photo) async {
    final reading = await readIdPhoto(photo.path);
    if (reading == null || !mounted) return;
    void fill(TextEditingController field, String? value) {
      if (value != null && (field.text.isEmpty || reading.machineRead)) {
        field.text = value;
        _readFromId = true;
      }
    }

    setState(() {
      _reading = IdReading(
        surname: reading.surname ?? _reading?.surname,
        givenName: reading.givenName ?? _reading?.givenName,
      );
      fill(_nin, reading.nin);
      fill(_card, reading.cardNumber);
      fill(_surname, reading.surname);
      fill(_given, reading.givenName);
      final birth = reading.birthDate;
      final year = DateTime.now().year;
      if (birth != null &&
          (_birthYear == null || reading.machineRead) &&
          birth.year >= year - 75 &&
          birth.year <= year - 18) {
        _birthYear = birth.year;
        _birthMonth = birth.month;
        _birthDay = birth.day;
      }
    });
  }

  Future<void> _upload(String kind, XFile photo) async {
    final bytes = await photo.readAsBytes();
    if (bytes.length > _maxPhotoBytes) {
      throw const ApiException('Choose a photo smaller than 5 MB.');
    }
    final api = widget.appState.api;
    final request =
        http.MultipartRequest('POST', api.uri('/v1/me/identity/documents'))
          ..headers['Authorization'] = 'Bearer ${api.token}'
          ..fields['kind'] = kind
          ..files.add(
            http.MultipartFile.fromBytes('file', bytes, filename: photo.name),
          );
    final response = await api.client
        .send(request)
        .then(http.Response.fromStream)
        .timeout(const Duration(seconds: 30));
    if (response.statusCode >= 400) {
      final body = jsonDecode(response.body);
      throw ApiException(uploadErrorMessage(body), response.statusCode);
    }
    if (mounted) setState(() => _uploaded.add(kind));
  }

  Future<void> _takeSelfie() async {
    final photo = await Navigator.of(
      context,
    ).push<XFile>(MaterialPageRoute(builder: (_) => const FaceCaptureScreen()));
    if (photo == null) return;
    await _run(() async {
      final problem = await _checkSelfie(photo);
      if (problem != null) {
        if (mounted) setState(() => _retry = (photo: photo, problem: problem));
        return;
      }
      await _upload('selfie', photo);
    });
  }

  int get _total => 6;

  /// Leaving asks first: photos already sent are kept, but typed details are not.
  Future<void> _leave() async {
    final leave = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Leave account setup?'),
        content: const Text(
          'Photos you sent are kept, but details you typed here will be lost.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialog).pop(false),
            child: const Text('Stay'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialog).pop(true),
            child: const Text('Leave'),
          ),
        ],
      ),
    );
    if (leave == true && mounted) context.go('/dashboard/home');
  }

  Widget _page({
    required int index,
    required List<Widget> children,
    required String action,
    required VoidCallback? onPressed,
    String? disabledReason,
  }) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      leading: IconButton(
        tooltip: 'Back',
        icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
        onPressed: _leave,
      ),
      bottom: PreferredSize(
        preferredSize: const Size.fromHeight(8),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 22),
          child: GlowProgress(value: index / _total),
        ),
      ),
    ),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(22),
        child: Column(
          children: [
            Expanded(
              child: Appear(
                key: ValueKey('$index$action'),
                child: ListView(children: children),
              ),
            ),
            ErrorLine(_error),
            const SizedBox(height: 14),
            PrimaryButton(
              label: action,
              busy: _busy,
              onPressed: onPressed,
              disabledReason: disabledReason,
            ),
          ],
        ),
      ),
    ),
  );

  Future<void> _chooseSource(String kind) async {
    final source = await showBlurSheet<ImageSource>(
      context,
      builder: (sheet) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Choose how to upload',
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 16),
              for (final (icon, label, value) in const [
                (LucideIcons400.camera, 'Camera', ImageSource.camera),
                (LucideIcons400.image, 'Photos', ImageSource.gallery),
              ]) ...[
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                    foregroundColor: context.lwPrimary,
                    side: BorderSide(color: context.lwPrimary),
                  ),
                  onPressed: () => Navigator.of(sheet).pop(value),
                  icon: Icon(icon),
                  label: Text(label),
                ),
                const SizedBox(height: 10),
              ],
            ],
          ),
        ),
      ),
    );
    if (source != null) await _pick(kind, source);
  }

  Widget _photo(String kind, int index) {
    final front = kind == 'id_front';
    return _page(
      index: index,
      action: 'Upload',
      onPressed: () => _chooseSource(kind),
      children: [
        const SizedBox(height: 24),
        _IdFrame(front: front),
        const SizedBox(height: 28),
        Text(
          front ? 'Front of National ID' : 'Back of National ID',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 28,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'Scan or upload a clear, full image of your official ID',
          textAlign: TextAlign.center,
          style: TextStyle(color: context.lw.text, fontSize: 17, height: 1.4),
        ),
        const SizedBox(height: 28),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            border: Border.all(color: context.lw.surfaceRaised, width: 2),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Text(
            'We use this to confirm who you are. Your photos are stored encrypted and only reviewing staff can open them.',
            textAlign: TextAlign.center,
            style: TextStyle(color: context.lw.text, fontSize: 15, height: 1.4),
          ),
        ),
      ],
    );
  }

  Widget _gap() => const SizedBox(height: 18);

  bool get _detailsValid => ninValid(_nin.text) && cardValid(_card.text);

  String? get _detailsReason {
    if (!ninValid(_nin.text)) return 'Enter your 14-character NIN.';
    if (!cardValid(_card.text)) return 'Enter your 9-digit card number.';
    return null;
  }

  Widget _boxField(
    TextEditingController controller,
    String label,
    String helper, {
    TextInputType? keyboardType,
    int? maxLength,
    bool upperCase = false,
    List<TextInputFormatter>? formatters,
    String? errorText,
    String? warning,
    bool readOnly = false,
    Widget? suffix,
    Key? key,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 24),
    child: TextField(
      key: key,
      controller: controller,
      keyboardType: keyboardType,
      maxLength: maxLength,
      readOnly: readOnly,
      inputFormatters: formatters,
      textCapitalization: upperCase
          ? TextCapitalization.characters
          : TextCapitalization.none,
      onChanged: (_) => setState(() => _error = null),
      style: TextStyle(color: context.lw.text, fontSize: 17),
      decoration: InputDecoration(
        labelText: label,
        helperText: warning ?? helper,
        errorText: errorText,
        errorMaxLines: 3,
        suffixIcon: suffix,
        helperMaxLines: 2,
        helperStyle: TextStyle(
          color: warning != null ? context.lw.danger : context.lw.textMuted,
          fontSize: 14,
        ),
        counterText: '',
        filled: false,
        labelStyle: TextStyle(color: context.lw.textMuted),
        floatingLabelStyle: TextStyle(color: context.lw.textMuted),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 18,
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

  Widget _details() => _page(
    index: 3,
    action: 'Confirm',
    onPressed: _detailsValid ? _confirmDetails : null,
    disabledReason: _detailsReason,
    children: [
      if (_status == 'rejected') ...[
        const ErrorLine('We could not verify your details. Please check them.'),
        _gap(),
      ],
      const SectionHeading(
        'ID card details',
        body: 'Ensure these details are as stated on the National ID.',
      ),
      if (_readFromId)
        Padding(
          padding: const EdgeInsets.only(bottom: 18),
          child: Text(
            'We filled in what we could read from your ID. Please check it.',
            style: TextStyle(color: context.lw.brandGreenText, fontSize: 15),
          ),
        ),
      _boxField(
        _nin,
        'NIN',
        'National ID Number (left side of the card)',
        maxLength: 14,
        upperCase: true,
        formatters: ninFormatters,
        errorText: ninProblem(_nin.text),
      ),
      _boxField(
        _card,
        'Card Number',
        'Card Number (bottom right of the card - numbers only)',
        keyboardType: TextInputType.number,
        maxLength: 9,
        formatters: cardFormatters,
        errorText: cardProblem(_card.text),
      ),
    ],
  );

  Widget _selfieTip(IconData icon, String label, {bool bad = false}) =>
      SizedBox(
        width: 96,
        child: Column(
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: bad
                    ? context.lw.danger.withValues(alpha: 0.14)
                    : context.lw.brandMint.withValues(alpha: 0.18),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                icon,
                color: bad ? context.lw.danger : context.lw.brandGreenText,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: bad ? context.lw.danger : context.lw.text,
                fontSize: 15,
              ),
            ),
          ],
        ),
      );

  Widget _selfie() => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      actions: [
        IconButton(
          tooltip: 'Close',
          icon: Icon(LucideIcons400.x, color: context.lw.text),
          onPressed: _leave,
        ),
      ],
    ),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 0, 22, 20),
        child: Column(
          children: [
            Expanded(
              child: Appear(
                child: ListView(
                  children: [
                    Text(
                      'Take a selfie',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: context.lw.text,
                        fontSize: 28,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 22),
                    Icon(
                      LucideIcons400.scanFace,
                      size: 130,
                      color: context.lw.brandGreenText,
                    ),
                    const SizedBox(height: 22),
                    Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: context.isDark
                            ? context.lw.surfaceRaised
                            : context.lw.surface,
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: softShadow(context),
                      ),
                      child: Wrap(
                        alignment: WrapAlignment.center,
                        spacing: 8,
                        runSpacing: 18,
                        children: [
                          _selfieTip(LucideIcons400.sun, 'Good lighting'),
                          _selfieTip(
                            LucideIcons400.userRound,
                            'Clean background',
                          ),
                          _selfieTip(
                            LucideIcons400.smartphone,
                            'Phone at eye level',
                          ),
                          _selfieTip(
                            LucideIcons400.move,
                            "Don't move face",
                            bad: true,
                          ),
                          _selfieTip(
                            LucideIcons400.hardHat,
                            "Don't cover face",
                            bad: true,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            ErrorLine(_error),
            const SizedBox(height: 14),
            PrimaryButton(
              label: 'Open front camera',
              busy: _busy,
              onPressed: _takeSelfie,
            ),
          ],
        ),
      ),
    ),
  );

  String _value(String key) => _text[key]!.text.trim();

  void _next(int step) => setState(() {
    _error = null;
    _setup = step;
  });

  String get _birthDate {
    String two(int value) => value.toString().padLeft(2, '0');
    return '$_birthYear-${two(_birthMonth!)}-${two(_birthDay!)}';
  }

  int? get _age {
    if (_birthYear == null || _birthMonth == null || _birthDay == null) {
      return null;
    }
    return ageOn(DateTime.now(), _birthYear!, _birthMonth!, _birthDay!);
  }

  bool get _birthKnown =>
      _birthYear != null && _birthMonth != null && _birthDay != null;

  /// Phone accounts are paid out to the number they signed in with.
  bool get _phoneAccount => widget.appState.phoneNumber.isNotEmpty;

  /// The payout number as +2567XXXXXXXX, once it is a complete MTN or Airtel number.
  String? get _moneyNumber {
    final raw = _phoneAccount ? widget.appState.phoneNumber : _value('money');
    final msisdn = normaliseMsisdn(raw);
    return msisdn != null && networkOf(msisdn) != null ? msisdn : null;
  }

  String get _fullName => [
    _given.text.trim(),
    _other.text.trim(),
    _surname.text.trim(),
  ].where((part) => part.isNotEmpty).join(' ');

  List<String> get _names => [_given.text, _other.text, _surname.text];

  /// Why Continue is disabled on the personal step, or null when it is ready.
  String? get _personalReason {
    if (_surname.text.trim().isEmpty || _given.text.trim().isEmpty) {
      return 'Enter your surname and given name.';
    }
    if (nameProblem(_surname.text) != null ||
        nameProblem(_given.text) != null ||
        nameProblem(_other.text, required: false) != null ||
        fullNameProblem(_names) != null) {
      return 'Check your names.';
    }
    if (_age == null) return 'Choose your date of birth.';
    if (ageProblem(_age) != null) return ageProblem(_age);
    if (_gender == null) return 'Choose your gender.';
    if (ninGenderProblem(_nin.text, _gender) != null) {
      return 'Your gender and NIN do not match.';
    }
    if (_moneyNumber == null) {
      return 'Enter an MTN or Airtel Mobile Money number.';
    }
    return null;
  }

  /// Saves the ID details, staying on this step if the server refuses them.
  Future<bool> _saveOnStep() async {
    var saved = false;
    await _run(() async {
      await _saveIdentity();
      saved = true;
    });
    return saved;
  }

  Future<void> _confirmDetails() async {
    // The date of birth is often read from the ID; without it, details are saved on the next step.
    if (_birthKnown && !await _saveOnStep()) return;
    if (mounted) setState(() => _detailsDone = true);
  }

  Future<void> _continuePersonal() async {
    if (await _saveOnStep() && mounted) _next(1);
  }

  /// Created when the address step is first shown, so its lists load only then.
  HomeAddressController get _home => _homeController ??= HomeAddressController(
    loadUnits: widget.loadAdminUnits,
  )..addListener(() => setState(() => _error = null));

  String get _addressLine => _home.value.line;

  bool get _agreed => _consents.values.every((agreed) => agreed);

  bool get _addressValid =>
      _home.value.complete &&
      _home.value.withinLimits &&
      _addressLine.length <= 200 &&
      _agreed;

  String? get _addressReason {
    if (!_home.value.complete) return 'Fill in your home address.';
    if (!_home.value.withinLimits || _addressLine.length > 200) {
      return 'Your address is too long.';
    }
    if (!_agreed) return 'Tick each agreement to continue.';
    return null;
  }

  Future<void> _saveIdentity() => widget.appState.api.request(
    'PUT',
    '/v1/me/identity',
    body: {
      'nin': _nin.text.trim().toUpperCase(),
      'card_number': _card.text.trim(),
      'date_of_birth': _birthDate,
    },
  );

  Future<SelfieProblem?> _checkSelfie(XFile photo) async {
    final problem = await compute(selfieProblem, await photo.readAsBytes());
    if (problem != null) return problem;
    return await photoShowsOneFace(photo.path) ? null : SelfieProblem.noFace;
  }

  /// After the home address: send everything for staff to review.
  Future<void> _submit() async {
    setState(() => _verifying = true);
    await _run(() async {
      if (!widget.appState.onboardingCompleted) {
        await widget.appState.api.request(
          'POST',
          '/v1/me/onboarding',
          body: {
            'full_name': _fullName,
            'mobile_money_number': _moneyNumber!.substring(1),
            'consents': {
              ..._consents,
              'marketing': widget.appState.onboardingMarketingConsent,
            },
            'profile': {
              'nationality': 'Ugandan',
              'district': _home.value.district,
              'address': _addressLine,
              'gender': _gender,
            },
          },
        );
        await widget.appState.refreshAccount();
      }
      await _send();
      await widget.appState.refreshAccount();
      if (mounted && !widget.appState.creditProfileCompleted) {
        context.go('/kyc/questions');
      }
    });
    if (mounted) setState(() => _verifying = false);
  }

  Future<void> _send() async {
    final data = await widget.appState.api.request(
      'POST',
      '/v1/me/identity/submission',
    );
    await widget.appState.refreshAccount();
    if (mounted) setState(() => _status = data['status'] as String);
  }

  Widget _dropdown<T>(
    String label,
    T? value,
    List<T> options,
    String Function(T) text,
    ValueChanged<T> changed, {
    Key? key,
  }) => DropdownButtonFormField<T>(
    key: key,
    initialValue: value,
    isExpanded: true,
    dropdownColor: context.lw.surfaceRaised,
    style: TextStyle(color: context.lw.text, fontSize: 16),
    icon: Icon(LucideIcons400.chevronDown, color: context.lw.text, size: 20),
    decoration: InputDecoration(
      labelText: label,
      filled: false,
      labelStyle: TextStyle(color: context.lw.textMuted),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide(color: context.lw.textMuted),
      ),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(text(option))),
    ],
    onChanged: (selected) => setState(() => changed(selected as T)),
  );

  Widget _personal() {
    final year = DateTime.now().year;
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    final age = _age;
    final days = daysInMonth(_birthYear, _birthMonth);
    void clampDay() {
      if (_birthDay != null &&
          _birthDay! > daysInMonth(_birthYear, _birthMonth)) {
        _birthDay = null;
      }
    }

    final ageError = ageProblem(age);
    final genderError = ninGenderProblem(_nin.text, _gender);
    final nameTooLong = fullNameProblem(_names);
    final reason = _personalReason;
    return _page(
      index: 5,
      action: 'Continue',
      onPressed: reason == null ? _continuePersonal : null,
      disabledReason: reason,
      children: [
        const SectionHeading(
          'Personal details',
          body: 'Enter your information exactly as stated on your ID.',
        ),
        _boxField(
          _surname,
          'Surname',
          'Surname as it appears on the card',
          upperCase: true,
          formatters: nameFormatters,
          maxLength: nameMaxLength,
          errorText: nameProblem(_surname.text),
          warning: differsFromId(_surname.text, _reading?.surname)
              ? 'This is different from your ID (${_reading!.surname}). Check it matches the card.'
              : null,
        ),
        _boxField(
          _given,
          'Given Name',
          'Given name as it appears on the card',
          upperCase: true,
          formatters: nameFormatters,
          maxLength: nameMaxLength,
          errorText: nameProblem(_given.text),
          warning: differsFromId(_given.text, _reading?.givenName)
              ? 'This is different from your ID (${_reading!.givenName}). Check it matches the card.'
              : null,
        ),
        _boxField(
          _other,
          'Other name (optional)',
          'Other given names',
          upperCase: true,
          formatters: nameFormatters,
          maxLength: nameMaxLength,
          errorText: nameProblem(_other.text, required: false) ?? nameTooLong,
        ),
        Text(
          'Date of birth',
          style: TextStyle(color: context.lw.text, fontSize: 17),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              flex: 5,
              child: _dropdown<int>(
                'Month',
                _birthMonth,
                [for (var m = 1; m <= 12; m++) m],
                (m) => months[m - 1],
                (m) {
                  _birthMonth = m;
                  clampDay();
                },
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 3,
              child: _dropdown<int>(
                'Day',
                _birthDay,
                [for (var d = 1; d <= days; d++) d],
                (d) => '$d',
                (d) => _birthDay = d,
                key: ValueKey('day-$days-$_birthDay'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 4,
              child: _dropdown<int>(
                'Year',
                _birthYear,
                [for (var y = year - 18; y >= year - 76; y--) y],
                (y) => '$y',
                (y) {
                  _birthYear = y;
                  clampDay();
                },
              ),
            ),
          ],
        ),
        if (ageError != null)
          ErrorLine(ageError)
        else if (age != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'That makes you $age years old',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
          ),
        const SizedBox(height: 24),
        Text('Gender', style: TextStyle(color: context.lw.text, fontSize: 17)),
        const SizedBox(height: 10),
        Row(
          children: [
            for (final (value, label, icon) in const [
              ('male', 'Male', LucideIcons400.mars),
              ('female', 'Female', LucideIcons400.venus),
            ]) ...[
              Expanded(
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(56),
                    foregroundColor: _gender == value
                        ? context.lw.brandGreenText
                        : context.lw.text,
                    side: BorderSide(
                      color: _gender == value
                          ? context.lw.brandMint
                          : context.lw.textMuted,
                      width: _gender == value ? 2 : 1,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  onPressed: () => setState(() => _gender = value),
                  icon: Icon(icon),
                  label: Text(label),
                ),
              ),
              if (value == 'male') const SizedBox(width: 10),
            ],
          ],
        ),
        ErrorLine(genderError),
        const SizedBox(height: 24),
        _moneyField(),
      ],
    );
  }

  Widget _moneyField() {
    final network = networkOf(
      _phoneAccount ? widget.appState.phoneNumber : _value('money'),
    );
    return _boxField(
      _text['money']!,
      'Mobile Money number',
      _phoneAccount
          ? 'Payouts go to the number you signed in with'
          : 'Where your loan will be sent (MTN or Airtel)',
      key: const ValueKey('money'),
      keyboardType: TextInputType.phone,
      readOnly: _phoneAccount,
      formatters: _phoneAccount ? null : [UgandaNumberFormatter()],
      errorText: _phoneAccount ? null : mobileMoneyProblem(_value('money')),
      suffix: Padding(
        padding: const EdgeInsets.all(8),
        child: NetworkBadge(network, size: 36),
      ),
    );
  }

  Widget _consent(String key, String text, LegalDocument? notice) =>
      CheckboxListTile(
        key: ValueKey('consent-$key'),
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        activeColor: context.lwPrimary,
        checkColor: context.lwOnPrimary,
        value: _consents[key],
        title: Text(
          text,
          style: TextStyle(color: context.lw.text, fontSize: 15),
        ),
        subtitle: notice == null
            ? null
            : Align(
                alignment: Alignment.centerLeft,
                child: GestureDetector(
                  onTap: () => context.push(notice.route),
                  child: Text(
                    'Read the ${notice.title.toLowerCase()}',
                    style: TextStyle(
                      color: context.lw.brandGreenText,
                      decoration: TextDecoration.underline,
                    ),
                  ),
                ),
              ),
        onChanged: (value) => setState(() => _consents[key] = value!),
      );

  Widget _address() => _page(
    index: 6,
    action: 'Submit',
    onPressed: _addressValid ? _submit : null,
    disabledReason: _addressReason,
    children: [
      const SectionHeading(
        'Home address',
        body: 'Enter your current home address',
      ),
      HomeAddressForm(controller: _home, locator: widget.addressLocator),
      const SizedBox(height: 8),
      _consent(
        'privacy_notice',
        'I have read the privacy notice.',
        LegalDocument.privacy,
      ),
      _consent(
        'credit_reference_check',
        'LendWise may check my credit history with a credit reference bureau.',
        LegalDocument.dataProtection,
      ),
      _consent(
        'identity_verification',
        'LendWise may verify my National ID and selfie.',
        LegalDocument.dataProtection,
      ),
      _consent(
        'accurate_information',
        'The information I have given is true and accurate.',
        LegalDocument.terms,
      ),
    ],
  );

  Widget _tipRow(IconData icon, String title, String body) => Row(
    children: [
      Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(
          color: context.lw.danger.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Icon(icon, color: context.lw.danger),
      ),
      const SizedBox(width: 14),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 18,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(body, style: TextStyle(color: context.lw.text, fontSize: 15)),
          ],
        ),
      ),
    ],
  );

  Widget _selfieRetry(XFile photo, SelfieProblem problem) => Scaffold(
    backgroundColor: context.lw.surface,
    body: SafeArea(
      child: Appear(
        child: Column(
          children: [
            const SizedBox(height: 24),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  LucideIcons400.circleX,
                  color: context.lw.danger,
                  size: 30,
                ),
                const SizedBox(width: 10),
                Text(
                  'Try again',
                  style: TextStyle(
                    color: context.lw.danger,
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              "We couldn't verify you",
              style: TextStyle(color: context.lw.danger, fontSize: 18),
            ),
            const SizedBox(height: 28),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                Column(
                  children: [
                    Container(
                      width: 150,
                      height: 150,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(color: context.lw.danger, width: 3),
                        image: DecorationImage(
                          fit: BoxFit.cover,
                          image: FileImage(File(photo.path)),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'Your photo',
                      style: TextStyle(color: context.lw.danger),
                    ),
                  ],
                ),
                Column(
                  children: [
                    Container(
                      width: 150,
                      height: 150,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: context.lw.brandMint,
                          width: 3,
                        ),
                      ),
                      child: Icon(
                        LucideIcons400.scanFace,
                        size: 84,
                        color: context.lw.brandGreenText,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'Good example',
                      style: TextStyle(color: context.lw.brandGreenText),
                    ),
                  ],
                ),
              ],
            ),
            const Spacer(),
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                color: context.lw.surfaceRaised,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(24),
                ),
              ),
              child: Column(
                children: [
                  switch (problem) {
                    SelfieProblem.tooDark => _tipRow(
                      LucideIcons400.sun,
                      'Too dark',
                      'Make sure your face is well lit.',
                    ),
                    SelfieProblem.blurry => _tipRow(
                      LucideIcons400.focus,
                      'Blurry',
                      'Hold steady until the photo is taken.',
                    ),
                    SelfieProblem.noFace => _tipRow(
                      LucideIcons400.scanFace,
                      'Face not clear',
                      'Keep one face in the oval, with nothing covering it.',
                    ),
                  },
                  const SizedBox(height: 26),
                  PrimaryButton(
                    label: 'Fix now',
                    onPressed: () {
                      setState(() => _retry = null);
                      _takeSelfie();
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final settled = _loading || _status == 'pending' || _status == 'verified';
    return PopScope(
      canPop: settled,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: _screen(),
    );
  }

  Widget _screen() {
    if (_status == 'pending' || _status == 'verified') {
      return WaitingPage(
        title: 'Waiting until uploaded documents are verified…',
        body: 'We are verifying your photos. Your patience is greatly appreciated!',
        action: TextButton(
          onPressed: () => context.go('/dashboard/home'),
          child: Text(
            'Go to home',
            style: TextStyle(color: context.lw.brandGreenText),
          ),
        ),
      );
    }
    if (_loading) {
      return Scaffold(
        backgroundColor: context.lw.surface,
        body: const LoadingView(),
      );
    }
    if (_status == 'rejected' && !_rejectionSeen) {
      return Scaffold(
        backgroundColor: context.lw.surface,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              children: [
                const Spacer(),
                Icon(LucideIcons400.userX, size: 110, color: context.lw.danger),
                const SizedBox(height: 22),
                Text(
                  "Sorry, we couldn't verify you",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const Spacer(flex: 2),
                PrimaryButton(
                  label: 'Fix details',
                  onPressed: () => setState(() => _rejectionSeen = true),
                ),
              ],
            ),
          ),
        ),
      );
    }
    if (!_uploaded.contains('id_front')) return _photo('id_front', 1);
    if (!_uploaded.contains('id_back')) return _photo('id_back', 2);
    if (!_detailsDone) return _details();
    if (_verifying && _retry == null) {
      return const WaitingPage(
        title: 'Verifying your details…',
        body: 'This only takes a moment.',
      );
    }
    final retry = _retry;
    if (retry != null) return _selfieRetry(retry.photo, retry.problem);
    if (!_uploaded.contains('selfie')) return _selfie();
    if (_setup == 0) return _personal();
    return _address();
  }
}

/// A drawn ID card inside scanning brackets.
class _IdFrame extends StatelessWidget {
  final bool front;
  const _IdFrame({required this.front});

  Widget _line(BuildContext context, double width) => Container(
    width: width,
    height: 7,
    margin: const EdgeInsets.only(bottom: 7),
    decoration: BoxDecoration(
      color: context.lw.brandMint.withValues(alpha: 0.6),
      borderRadius: BorderRadius.circular(4),
    ),
  );

  @override
  Widget build(BuildContext context) => Center(
    child: CustomPaint(
      painter: _BracketsPainter(context.lw.brandMint),
      child: Padding(
        padding: const EdgeInsets.all(9),
        child: Container(
          width: 200,
          height: 126,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: context.lw.surfaceRaised,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Icon(
                front ? LucideIcons400.scanFace : LucideIcons400.fingerprint,
                size: 64,
                color: context.lw.text,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    _line(context, 92),
                    _line(context, 70),
                    _line(context, 84),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _BracketsPainter extends CustomPainter {
  final Color color;
  const _BracketsPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    const arm = 26.0;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;
    final (w, h) = (size.width, size.height);
    canvas
      ..drawPath(
        Path()
          ..moveTo(0, arm)
          ..lineTo(0, 0)
          ..lineTo(arm, 0),
        paint,
      )
      ..drawPath(
        Path()
          ..moveTo(w - arm, 0)
          ..lineTo(w, 0)
          ..lineTo(w, arm),
        paint,
      )
      ..drawPath(
        Path()
          ..moveTo(0, h - arm)
          ..lineTo(0, h)
          ..lineTo(arm, h),
        paint,
      )
      ..drawPath(
        Path()
          ..moveTo(w - arm, h)
          ..lineTo(w, h)
          ..lineTo(w, h - arm),
        paint,
      );
  }

  @override
  bool shouldRepaint(_BracketsPainter oldDelegate) =>
      oldDelegate.color != color;
}
