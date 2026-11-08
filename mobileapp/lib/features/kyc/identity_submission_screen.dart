import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../auth/sms_code.dart';
import 'face_capture_screen.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';

const _maxPhotoBytes = 5 * 1024 * 1024;

/// Account setup: both sides of the ID, its details, the borrower's profile and consents.
class IdentitySubmissionScreen extends StatefulWidget {
  final AppState appState;
  const IdentitySubmissionScreen({super.key, required this.appState});
  @override
  State<IdentitySubmissionScreen> createState() =>
      _IdentitySubmissionScreenState();
}

class _IdentitySubmissionScreenState extends State<IdentitySubmissionScreen> {
  final _nin = TextEditingController();
  final _card = TextEditingController();
  final _dob = TextEditingController();
  final _uploaded = <String>{};
  final _text = <String, TextEditingController>{
    for (final key in [
      'name',
      'money',
      'nationality',
      'district',
      'address',
      'occupation',
      'income',
    ])
      key: TextEditingController(),
  };
  String _employment = 'employed';
  String _source = 'salary';
  bool _terms = false;
  bool _credit = false;
  bool _accurate = false;
  bool _identity = false;
  late bool _marketing = widget.appState.marketingOptIn;
  int _setup = 0;
  bool _busy = true;
  bool _loading = true;
  bool _detailsDone = false;
  String? _error;
  String _status = 'not_started';
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _text['nationality']!.text = 'Ugandan';
    _text['money']!.text = widget.appState.phoneNumber;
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
    _dob.dispose();
    for (final controller in _text.values) {
      controller.dispose();
    }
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

  Future<void> _saveDetails() => _run(() async {
    await widget.appState.api.request(
      'PUT',
      '/v1/me/identity',
      body: {
        'nin': _nin.text.trim().toUpperCase(),
        'card_number': _card.text.trim(),
        'date_of_birth': _dob.text.trim(),
      },
    );
    if (mounted) setState(() => _detailsDone = true);
  });

  Future<void> _pick(String kind, ImageSource source) => _run(() async {
    final photo = await ImagePicker().pickImage(
      source: source,
      imageQuality: 85,
      maxWidth: 2400,
    );
    if (photo != null) await _upload(kind, photo);
  });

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
      throw ApiException(
        body['detail'] is String
            ? body['detail'] as String
            : 'Upload failed. Please try again.',
        response.statusCode,
      );
    }
    if (mounted) setState(() => _uploaded.add(kind));
  }

  Future<void> _takeSelfie() async {
    final photo = await Navigator.of(
      context,
    ).push<XFile>(MaterialPageRoute(builder: (_) => const FaceCaptureScreen()));
    if (photo != null) await _run(() => _upload('selfie', photo));
  }

  int get _total => widget.appState.onboardingCompleted ? 4 : 7;

  Widget _page({
    required int index,
    required List<Widget> children,
    required String action,
    required VoidCallback? onPressed,
  }) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      leading: IconButton(
        tooltip: 'Back',
        icon: Icon(LucideIcons300.arrowLeft, color: context.lw.text),
        onPressed: () => context.go('/dashboard/home'),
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
            PrimaryButton(label: action, busy: _busy, onPressed: onPressed),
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
                (LucideIcons300.camera, 'Camera', ImageSource.camera),
                (LucideIcons300.image, 'Photos', ImageSource.gallery),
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

  bool get _detailsValid =>
      RegExp(r'^C[MF][A-Z0-9]{12}$').hasMatch(_nin.text.trim().toUpperCase()) &&
      RegExp(r'^\d{9}$').hasMatch(_card.text.trim()) &&
      RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(_dob.text.trim());

  Widget _boxField(
    TextEditingController controller,
    String label,
    String helper, {
    TextInputType? keyboardType,
    int? maxLength,
    bool upperCase = false,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 24),
    child: TextField(
      controller: controller,
      keyboardType: keyboardType,
      maxLength: maxLength,
      textCapitalization: upperCase
          ? TextCapitalization.characters
          : TextCapitalization.none,
      onChanged: (_) => setState(() => _error = null),
      style: TextStyle(color: context.lw.text, fontSize: 17),
      decoration: InputDecoration(
        labelText: label,
        helperText: helper,
        helperMaxLines: 2,
        helperStyle: TextStyle(color: context.lw.textMuted, fontSize: 14),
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
    onPressed: _detailsValid ? _saveDetails : null,
    children: [
      if (_status == 'rejected') ...[
        const ErrorLine('We could not verify your details. Please check them.'),
        _gap(),
      ],
      const SectionHeading(
        'ID card details',
        body: 'Ensure these details are as stated on the National ID.',
      ),
      _boxField(
        _nin,
        'NIN',
        'National ID Number (left side of the card)',
        maxLength: 14,
        upperCase: true,
      ),
      _boxField(
        _card,
        'Card Number',
        'Card Number (bottom right of the card - numbers only)',
        keyboardType: TextInputType.number,
        maxLength: 9,
      ),
      _boxField(
        _dob,
        'Date of birth',
        'As on the card, written YYYY-MM-DD',
        keyboardType: TextInputType.datetime,
        maxLength: 10,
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
          icon: Icon(LucideIcons300.x, color: context.lw.text),
          onPressed: () => context.go('/dashboard/home'),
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
                      LucideIcons300.scanFace,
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
                          _selfieTip(LucideIcons300.sun, 'Good lighting'),
                          _selfieTip(
                            LucideIcons300.userRound,
                            'Clean background',
                          ),
                          _selfieTip(
                            LucideIcons300.smartphone,
                            'Phone at eye level',
                          ),
                          _selfieTip(
                            LucideIcons300.move,
                            "Don't move face",
                            bad: true,
                          ),
                          _selfieTip(
                            LucideIcons300.hardHat,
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

  void _checkAboutYou() {
    if ([
      'name',
      'nationality',
      'district',
      'address',
    ].any((key) => _value(key).length < 2)) {
      return setState(() => _error = 'Please fill in every field.');
    }
    if (internationalPhone(_value('money')) == null) {
      return setState(
        () => _error = 'Enter your Mobile Money number, like 0772123456.',
      );
    }
    _next(1);
  }

  void _checkIncome() {
    if (_value('occupation').length < 2 ||
        !RegExp(r'^\d+$').hasMatch(_value('income'))) {
      return setState(
        () => _error = 'Enter your occupation and monthly income in whole UGX.',
      );
    }
    _next(2);
  }

  Future<void> _finish() async {
    if (!_terms || !_credit || !_accurate || !_identity) {
      return setState(
        () => _error = 'Please confirm the required declarations.',
      );
    }
    await _run(() async {
      await widget.appState.api.request(
        'POST',
        '/v1/me/onboarding',
        body: {
          'full_name': _value('name'),
          'mobile_money_number': internationalPhone(_value('money'))!
              .substring(1),
          'consents': {
            'privacy_notice': _terms,
            'credit_reference_check': _credit,
            'accurate_information': _accurate,
            'identity_verification': _identity,
            'marketing': _marketing,
          },
          'profile': {
            'nationality': _value('nationality'),
            'district': _value('district'),
            'address': _value('address'),
            'employment_status': _employment,
            'occupation': _value('occupation'),
            'income_source': _source,
            'monthly_income': _value('income'),
          },
        },
      );
      await widget.appState.refreshAccount();
      await _send();
    });
  }

  Future<void> _send() async {
    final data = await widget.appState.api.request(
      'POST',
      '/v1/me/identity/submission',
    );
    await widget.appState.refreshAccount();
    if (mounted) setState(() => _status = data['status'] as String);
  }

  Widget _choice(
    String label,
    String value,
    List<String> options,
    ValueChanged<String> changed,
  ) => DropdownButtonFormField<String>(
    initialValue: value,
    dropdownColor: context.lw.surfaceRaised,
    style: TextStyle(color: context.lw.text, fontSize: 18),
    decoration: InputDecoration(
      labelText: label,
      filled: false,
      labelStyle: TextStyle(color: context.lw.textMuted),
      contentPadding: const EdgeInsets.symmetric(horizontal: 22, vertical: 20),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(34),
        borderSide: BorderSide(color: context.lw.textMuted),
      ),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(
          value: option,
          child: Text(option.replaceAll('_', ' ')),
        ),
    ],
    onChanged: (selected) => setState(() => changed(selected!)),
  );

  Widget _consent(String text, bool value, ValueChanged<bool> changed) =>
      CheckboxListTile(
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        activeColor: context.lwPrimary,
        checkColor: context.lwOnPrimary,
        value: value,
        title: Text(text, style: TextStyle(color: context.lw.text)),
        onChanged: (selected) => setState(() => changed(selected!)),
      );

  Widget _aboutYou() => _page(
    index: 5,
    action: 'Continue',
    onPressed: _checkAboutYou,
    children: [
      const SectionHeading('About you'),
      PillField(controller: _text['name']!, hint: 'Full name, as on your ID'),
      _gap(),
      PillField(
        controller: _text['money']!,
        hint: 'Mobile Money number',
        keyboardType: TextInputType.phone,
      ),
      _gap(),
      PillField(controller: _text['nationality']!, hint: 'Nationality'),
      _gap(),
      PillField(controller: _text['district']!, hint: 'District'),
      _gap(),
      PillField(controller: _text['address']!, hint: 'Village, parish or area'),
    ],
  );

  Widget _income() => _page(
    index: 6,
    action: 'Continue',
    onPressed: _checkIncome,
    children: [
      const SectionHeading('Your income'),
      _choice('Employment', _employment, [
        'employed',
        'self_employed',
        'student',
        'unemployed',
        'other',
      ], (value) => _employment = value),
      _gap(),
      PillField(controller: _text['occupation']!, hint: 'Occupation'),
      _gap(),
      _choice('Main income source', _source, [
        'salary',
        'business',
        'farming',
        'remittances',
        'pension',
        'other',
      ], (value) => _source = value),
      _gap(),
      PillField(
        controller: _text['income']!,
        hint: 'Monthly income (UGX)',
        keyboardType: TextInputType.number,
      ),
    ],
  );

  Widget _consents() => _page(
    index: 7,
    action: 'Send for verification',
    onPressed: _finish,
    children: [
      const SectionHeading('Consents'),
      _consent(
        'I have read and I understand the loan terms and the privacy policy. *',
        _terms,
        (value) => _terms = value,
      ),
      _consent(
        'I consent to credit reference checks for my application. *',
        _credit,
        (value) => _credit = value,
      ),
      _consent(
        'I consent to verification of my identity documents. *',
        _identity,
        (value) => _identity = value,
      ),
      _consent(
        'The information I gave is accurate. *',
        _accurate,
        (value) => _accurate = value,
      ),
      _consent(
        'I agree to receive marketing information.',
        _marketing,
        (value) => _marketing = value,
      ),
      Text(
        'Fields marked with * are required',
        style: TextStyle(color: context.lw.brandGreenText),
      ),
    ],
  );

  @override
  Widget build(BuildContext context) {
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
    if (!_uploaded.contains('id_front')) return _photo('id_front', 1);
    if (!_uploaded.contains('id_back')) return _photo('id_back', 2);
    if (!_detailsDone) return _details();
    if (!_uploaded.contains('selfie')) return _selfie();
    if (widget.appState.onboardingCompleted) {
      return _page(
        index: 4,
        action: 'Send for verification',
        onPressed: () => _run(_send),
        children: const [
          SectionHeading(
            'Ready to send',
            body: 'Staff will check your details and photos.',
          ),
        ],
      );
    }
    return switch (_setup) {
      0 => _aboutYou(),
      1 => _income(),
      _ => _consents(),
    };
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
                front ? LucideIcons300.scanFace : LucideIcons300.fingerprint,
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
