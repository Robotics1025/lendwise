import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/lendwise_tokens.dart';

extension LendwiseContext on BuildContext {
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
  LendwiseColors get lw => isDark ? LendwiseColors.dark : LendwiseColors.light;

  /// Navy on light surfaces, mint on dark ones, where navy would disappear.
  Color get lwPrimary => isDark ? lw.brandMint : lw.brandNavy;
  Color get lwOnPrimary => isDark ? lw.brandNavy : Colors.white;
}

class LendwiseLogo extends StatelessWidget {
  final double size;
  const LendwiseLogo({super.key, this.size = 44});

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'LendWise',
    excludeSemantics: true,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: size,
          height: size,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: context.lw.brandMint,
            borderRadius: BorderRadius.circular(size / 4),
          ),
          child: Text(
            'L',
            style: TextStyle(
              color: context.lw.brandNavy,
              fontSize: size * 0.6,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'LENDWISE',
          style: TextStyle(
            color: context.lw.text,
            fontSize: size * 0.36,
            letterSpacing: size * 0.09,
          ),
        ),
      ],
    ),
  );
}

class PrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool accent;
  final bool busy;
  const PrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.accent = false,
    this.busy = false,
  });

  @override
  Widget build(BuildContext context) {
    final background = accent ? context.lw.brandMint : context.lwPrimary;
    final foreground = accent ? context.lw.brandNavy : context.lwOnPrimary;
    return SizedBox(
      width: double.infinity,
      height: 58,
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: background,
          foregroundColor: foreground,
          disabledBackgroundColor: context.lw.surfaceRaised,
          disabledForegroundColor: context.lw.textMuted,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(accent ? 29 : 14),
          ),
          textStyle: const TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w600,
            letterSpacing: 0.6,
          ),
        ),
        onPressed: busy ? null : onPressed,
        child: busy
            ? SizedBox.square(
                dimension: 22,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  color: context.lw.textMuted,
                ),
              )
            : Text(label),
      ),
    );
  }
}

class PillField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final TextInputType? keyboardType;
  final bool obscure;
  final int? maxLength;
  final ValueChanged<String>? onChanged;
  const PillField({
    super.key,
    required this.controller,
    required this.hint,
    this.keyboardType,
    this.obscure = false,
    this.maxLength,
    this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color color, double width) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(34),
      borderSide: BorderSide(color: color, width: width),
    );
    return TextField(
      controller: controller,
      keyboardType: keyboardType,
      obscureText: obscure,
      maxLength: maxLength,
      onChanged: onChanged,
      style: TextStyle(color: context.lw.text, fontSize: 18),
      decoration: InputDecoration(
        labelText: hint,
        counterText: '',
        filled: false,
        floatingLabelStyle: TextStyle(color: context.lw.text),
        labelStyle: TextStyle(color: context.lw.textMuted, fontSize: 18),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 22,
          vertical: 20,
        ),
        enabledBorder: border(context.lw.textMuted, 1),
        focusedBorder: border(context.lwPrimary, 2),
      ),
    );
  }
}

/// Keeps nine digits of a Uganda mobile number, shown as 701-648-706.
class UgandaNumberFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.startsWith('256')) digits = digits.substring(3);
    if (digits.startsWith('0')) digits = digits.substring(1);
    if (digits.length > 9) digits = digits.substring(0, 9);
    final buffer = StringBuffer();
    for (var index = 0; index < digits.length; index++) {
      if (index == 3 || index == 6) buffer.write('-');
      buffer.write(digits[index]);
    }
    final text = buffer.toString();
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}

/// A mobile number after a fixed Uganda country code.
class UgandaPhoneField extends StatelessWidget {
  final TextEditingController controller;
  final VoidCallback onDone;
  const UgandaPhoneField({
    super.key,
    required this.controller,
    required this.onDone,
  });

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color color, double width) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(34),
      borderSide: BorderSide(color: color, width: width),
    );
    return TextField(
      controller: controller,
      keyboardType: TextInputType.phone,
      textInputAction: TextInputAction.done,
      onSubmitted: (_) => onDone(),
      autofillHints: const [AutofillHints.telephoneNumberNational],
      inputFormatters: [UgandaNumberFormatter()],
      style: TextStyle(color: context.lw.text, fontSize: 18),
      decoration: InputDecoration(
        labelText: 'Enter your mobile number',
        hintText: '772-123-456',
        hintStyle: TextStyle(color: context.lw.textMuted),
        filled: false,
        floatingLabelBehavior: FloatingLabelBehavior.always,
        floatingLabelStyle: TextStyle(color: context.lw.text),
        labelStyle: TextStyle(color: context.lw.text),
        prefixIcon: Icon(Icons.smartphone, color: context.lw.text),
        prefixIconConstraints: const BoxConstraints(minWidth: 56),
        prefix: Text(
          '+256 (0)  ',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 18,
            fontWeight: FontWeight.w700,
          ),
        ),
        contentPadding: const EdgeInsets.symmetric(vertical: 20),
        enabledBorder: border(context.lw.textMuted, 1),
        focusedBorder: border(context.lwPrimary, 2),
      ),
    );
  }
}

class ErrorLine extends StatelessWidget {
  final String? message;
  const ErrorLine(this.message, {super.key});

  @override
  Widget build(BuildContext context) => message == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 14),
          child: Semantics(
            liveRegion: true,
            child: Text(
              message!,
              style: TextStyle(color: context.lw.danger, fontSize: 15),
            ),
          ),
        );
}

/// Top bar, centred logo, optional step title and a scrolling form.
class FormPage extends StatelessWidget {
  final String? stepTitle;
  final VoidCallback? onBack;
  final bool centered;
  final List<Widget> children;
  const FormPage({
    super.key,
    this.stepTitle,
    this.onBack,
    this.centered = false,
    required this.children,
  });

  Widget _centered(Widget logo) => LayoutBuilder(
    builder: (context, constraints) => SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: constraints.maxHeight - 48),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [logo, const SizedBox(height: 36), ...children],
          ),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      shape: centered
          ? null
          : Border(bottom: BorderSide(color: context.lw.surfaceRaised)),
      automaticallyImplyLeading: false,
      leading: onBack == null
          ? null
          : IconButton(
              tooltip: 'Back',
              icon: Icon(Icons.arrow_back, color: context.lw.text),
              onPressed: onBack,
            ),
    ),
    body: SafeArea(
      child: centered
          ? _centered(const LendwiseLogo(size: 56))
          : ListView(
              padding: const EdgeInsets.fromLTRB(22, 28, 22, 24),
              children: [
                const Center(child: LendwiseLogo()),
                if (stepTitle != null) ...[
                  const SizedBox(height: 32),
                  Center(
                    child: Text(
                      stepTitle!,
                      style: TextStyle(
                        color: context.lw.text,
                        fontSize: 23,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 32),
                ...children,
              ],
            ),
    ),
  );
}

class SectionHeading extends StatelessWidget {
  final String title;
  final String? body;
  final bool centered;
  const SectionHeading(
    this.title, {
    super.key,
    this.body,
    this.centered = false,
  });

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 24),
    child: Column(
      crossAxisAlignment: centered
          ? CrossAxisAlignment.center
          : CrossAxisAlignment.start,
      children: [
        Text(
          title,
          textAlign: centered ? TextAlign.center : TextAlign.start,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 25,
            fontWeight: FontWeight.w700,
          ),
        ),
        if (body != null) ...[
          const SizedBox(height: 16),
          Text(
            body!,
            textAlign: centered ? TextAlign.center : TextAlign.start,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 17,
              height: 1.45,
            ),
          ),
        ],
      ],
    ),
  );
}

/// The logo above a bold message, for a moment the borrower has to wait.
class WaitingPage extends StatelessWidget {
  final String title;
  final String body;
  final Widget? action;
  const WaitingPage({
    super.key,
    required this.title,
    required this.body,
    this.action,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const LendwiseLogo(size: 56),
            const SizedBox(height: 40),
            Text(
              title,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 29,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 24),
            Text(
              body,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 17,
                height: 1.45,
              ),
            ),
            if (action != null) ...[const SizedBox(height: 32), action!],
          ],
        ),
      ),
    ),
  );
}

/// Uganda shillings with thousands separators, from the API's decimal string.
String shillings(Object? amount) {
  final whole = '$amount'.split('.').first;
  final grouped = whole.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  return 'UGX $grouped';
}
