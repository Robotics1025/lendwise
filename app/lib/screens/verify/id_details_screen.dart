import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';

/// Top bar used by the ID steps on light pages: round back button, title,
/// "3 of 5", and the six-part progress line under it.
class StepHeader extends StatelessWidget {
  const StepHeader({
    super.key,
    required this.title,
    required this.step,
    required this.onBack,
    this.backdrop = true,
  });

  final bool backdrop;
  final String title;
  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Container(
      color: backdrop && !context.isDark ? Colors.white : null,
      padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
      child: Row(
        children: [
          Semantics(
            button: true,
            label: 'Back',
            child: LwPressable(
              onTap: onBack,
              child: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: context.c(0xF5F7F5),
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: LwSvg(
                  'chev_left_22',
                  width: 22,
                  height: 22,
                  color: c.ink,
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: lwText(
                16,
                weight: FontWeight.w600,
                color: c.ink,
                height: 1.3,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            '$step of 5',
            style: lwText(
              14,
              weight: FontWeight.w500,
              color: context.isDark
                  ? const Color(0xFFDCB0F4)
                  : const Color(0xFF7832A1),
              height: 1.3,
            ),
          ),
        ],
      ),
    );
  }
}

class StepProgress extends StatelessWidget {
  const StepProgress({super.key, required this.done});

  final int done;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      for (var i = 0; i < 6; i++) ...[
        if (i > 0) const SizedBox(width: 5),
        Expanded(
          child: Container(
            height: 5,
            decoration: BoxDecoration(
              color: i < done ? const Color(0xFF7832A1) : context.c(0xE4E9E6),
              borderRadius: BorderRadius.circular(3),
            ),
          ),
        ),
      ],
    ],
  );
}

enum Gender { female, male }

/// What the borrower confirms on K3. Prefilled from the ID photo.
class IdDetails {
  IdDetails({
    this.surname = '',
    this.givenName = '',
    this.otherNames = '',
    this.dateOfBirth,
    this.gender,
    this.nationality = 'Ugandan',
    this.nin = '',
    this.cardNumber = '',
  });

  String surname;
  String givenName;
  String otherNames;
  DateTime? dateOfBirth;
  Gender? gender;
  String nationality;
  String nin;
  String cardNumber;

  bool get complete =>
      surname.trim().isNotEmpty &&
      givenName.trim().isNotEmpty &&
      dateOfBirth != null &&
      gender != null &&
      RegExp(r'^[A-Z0-9]{14}$').hasMatch(nin.replaceAll(' ', '')) &&
      cardNumber.trim().length >= 9;
}

/// K3 "ID card details".
class IdDetailsScreen extends StatefulWidget {
  const IdDetailsScreen({
    super.key,
    required this.details,
    required this.prefilled,
    required this.onBack,
    required this.onContinue,
  });

  final IdDetails details;
  final bool prefilled;
  final VoidCallback onBack;
  final VoidCallback onContinue;

  @override
  State<IdDetailsScreen> createState() => _IdDetailsScreenState();
}

class _IdDetailsScreenState extends State<IdDetailsScreen> {
  IdDetails get d => widget.details;

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: d.dateOfBirth ?? DateTime(now.year - 25),
      firstDate: DateTime(now.year - 100),
      lastDate: DateTime(now.year - 18, now.month, now.day),
    );
    if (picked != null) setState(() => d.dateOfBirth = picked);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final border = context.c(0xE4E9E6);
    Widget label(String t) => Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      child: Text(
        t,
        style: lwText(14, weight: FontWeight.w600, color: c.ink, height: 1.3),
      ),
    );
    InputDecoration deco(String? hint) => InputDecoration(
      isCollapsed: true,
      border: InputBorder.none,
      hintText: hint,
      hintStyle: lwText(16, weight: FontWeight.w500, color: purple),
    );
    Widget box({required Widget child, VoidCallback? onTap}) => GestureDetector(
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 48),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: border, width: 1.5),
        ),
        alignment: Alignment.centerLeft,
        child: child,
      ),
    );
    Widget field(
      String initial,
      ValueChanged<String> onChanged, {
      String? hint,
      TextCapitalization caps = TextCapitalization.characters,
      List<TextInputFormatter>? formatters,
    }) => box(
      child: TextFormField(
        initialValue: initial,
        onChanged: (v) => setState(() => onChanged(v)),
        textCapitalization: caps,
        inputFormatters: formatters,
        style: lwText(16, weight: FontWeight.w500, color: c.ink, height: 1.3),
        cursorColor: c.ink,
        decoration: deco(hint),
      ),
    );
    Widget gender(Gender g, String text) {
      final on = d.gender == g;
      return Expanded(
        child: LwPressable(
          onTap: () => setState(() => d.gender = g),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: on ? context.c(0xF0E6F5) : c.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: on ? const Color(0xFF7832A1) : border,
                width: on ? 2 : 1.5,
              ),
            ),
            alignment: Alignment.center,
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: lwText(16, weight: FontWeight.w600, color: c.ink),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          children: [
            StepHeader(
              title: 'Your National ID',
              step: 3,
              onBack: widget.onBack,
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 6, 24, 16),
                children: [
                  const StepProgress(done: 3),
                  const SizedBox(height: 8),
                  Text(
                    'ID card details',
                    style: lwText(
                      26,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Enter your information exactly as stated on your ID.',
                    style: lwText(15, color: purple, height: 1.3),
                  ),
                  if (widget.prefilled) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: context.c(0xF0E6F5),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          LwSvg(
                            'note_check',
                            width: 18,
                            height: 18,
                            color: purple,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'We filled in what we could read from your ID. Please check it.',
                              style: lwText(
                                13,
                                weight: FontWeight.w500,
                                color: c.ink,
                                height: 1.3,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  label('Surname'),
                  field(d.surname, (v) => d.surname = v),
                  label('Given name'),
                  field(d.givenName, (v) => d.givenName = v),
                  label('Other given names'),
                  field(
                    d.otherNames,
                    (v) => d.otherNames = v,
                    hint: 'Optional',
                  ),
                  label('Date of birth'),
                  box(
                    onTap: _pickDate,
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            d.dateOfBirth == null
                                ? 'Choose a date'
                                : DateFormat('d MMMM y').format(d.dateOfBirth!),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: lwText(
                              16,
                              weight: FontWeight.w500,
                              color: d.dateOfBirth == null ? purple : c.ink,
                              height: 1.3,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        LwSvg(
                          'icon_calendar',
                          width: 20,
                          height: 20,
                          color: purple,
                        ),
                      ],
                    ),
                  ),
                  label('Gender'),
                  Row(
                    children: [
                      gender(Gender.female, 'Female'),
                      const SizedBox(width: 10),
                      gender(Gender.male, 'Male'),
                    ],
                  ),
                  label('Nationality'),
                  box(
                    child: Text(
                      d.nationality,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: lwText(16, weight: FontWeight.w500, color: purple),
                    ),
                  ),
                  label('NIN'),
                  field(
                    d.nin,
                    (v) => d.nin = v.toUpperCase(),
                    formatters: [
                      FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]')),
                      LengthLimitingTextInputFormatter(14),
                    ],
                  ),
                  label('Card number'),
                  field(
                    d.cardNumber,
                    (v) => d.cardNumber = v,
                    caps: TextCapitalization.none,
                    formatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(12),
                    ],
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 6, 24, 18),
              child: LwButton(
                label: 'Continue',
                height: 56,
                fontSize: 17,
                onPressed: d.complete ? widget.onContinue : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
