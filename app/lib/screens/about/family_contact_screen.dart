import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_native_contact_picker/flutter_native_contact_picker.dart';

import '../../data/mobile_money.dart';
import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../verify/payout_address_screens.dart' show AirtelLogo, MtnLogo;

class FamilyContact {
  String label = '';
  String phone = '';
  String fullName = '';

  bool get complete =>
      normaliseMsisdn(phone) != null &&
      fullName.trim().split(RegExp(r'\s+')).length >= 2;

  String get initials {
    final source = label.isNotEmpty ? label : fullName;
    final parts = source
        .trim()
        .split(RegExp(r'\s+'))
        .where((p) => p.isNotEmpty)
        .toList();
    if (parts.isEmpty) return '';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return (parts.first[0] + parts.last[0]).toUpperCase();
  }
}

/// FC1 "Family contact · empty" and FC3 "filled".
class FamilyContactScreen extends StatefulWidget {
  const FamilyContactScreen({
    super.key,
    required this.contact,
    required this.onBack,
    required this.onHelp,
    required this.onNext,
  });

  final FamilyContact contact;
  final VoidCallback onBack;
  final VoidCallback onHelp;
  final VoidCallback onNext;

  @override
  State<FamilyContactScreen> createState() => _FamilyContactScreenState();
}

class _FamilyContactScreenState extends State<FamilyContactScreen> {
  late final _name = TextEditingController(text: widget.contact.fullName);
  FamilyContact get f => widget.contact;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  /// FC2: Android's own contact picker. Only the chosen contact is shared
  /// with LendWise; the app never reads the address book.
  Future<void> _pickFromContacts() async {
    final picked = await FlutterNativeContactPicker().selectPhoneNumber();
    if (picked == null || !mounted) return;
    setState(() {
      f.label = picked.fullName ?? '';
      f.phone = picked.selectedPhoneNumber ?? picked.phoneNumbers?.first ?? '';
    });
  }

  Future<void> _enterNumber() async {
    final saved = await showEnterNumberSheet(context, f);
    if (saved == true && mounted) {
      setState(() => _name.text = f.fullName);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final purple = context.isDark
        ? const Color(0xFFDCB0F4)
        : const Color(0xFF7832A1);
    final has = f.phone.isNotEmpty;
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 52,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Row(
                  children: [
                    LwBackArrow(onTap: widget.onBack, color: c.inkStrong),
                    const Spacer(),
                    GestureDetector(
                      onTap: widget.onHelp,
                      child: Text(
                        'Help',
                        style: lwText(
                          17,
                          weight: FontWeight.w700,
                          color: purple,
                          height: 1.35,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 6, 24, 0),
              child: LayoutBuilder(
                builder: (context, box) => Stack(
                  children: [
                    Container(
                      height: 5,
                      decoration: BoxDecoration(
                        color: context.c(0xF0E6F5),
                        borderRadius: BorderRadius.circular(3),
                      ),
                    ),
                    Container(
                      width: box.maxWidth * 0.54,
                      height: 5,
                      decoration: BoxDecoration(
                        color: const Color(0xFF7832A1),
                        borderRadius: BorderRadius.circular(3),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x591FA84A),
                            blurRadius: 10,
                            offset: Offset(0, 3),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
                children: [
                  // Figma FC1 sets the empty form low on the screen.
                  SizedBox(
                    height: MediaQuery.sizeOf(context).height < 680
                        ? (has ? 24 : 48)
                        : (has ? 202 : 340),
                  ),
                  Text(
                    'Family contact',
                    style: lwText(
                      32,
                      weight: FontWeight.w700,
                      color: c.ink,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Please give the phone number of a close family member (parent, sibling, child).',
                    style: lwText(17, color: c.ink, height: 1.35),
                  ),
                  const SizedBox(height: 18),
                  if (!has)
                    LwPressable(
                      onTap: _pickFromContacts,
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 76),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 19,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color: const Color(0xFF7832A1),
                            width: 1.5,
                          ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 48,
                              height: 48,
                              decoration: BoxDecoration(
                                color: context.c(0xF0E6F5),
                                shape: BoxShape.circle,
                              ),
                              alignment: Alignment.center,
                              child: LwSvg('nav_account', width: 26, height: 26, color: purple),
                            ),
                            Expanded(
                              child: Text(
                                'Select from contacts',
                                textAlign: TextAlign.center,
                                style: lwText(
                                  18,
                                  weight: FontWeight.w700,
                                  color: purple,
                                  height: 1.35,
                                ),
                              ),
                            ),
                            const SizedBox(width: 48),
                          ],
                        ),
                      ),
                    )
                  else ...[
                    LwPressable(
                      onTap: _enterNumber,
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 84),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: const Color(0xFF7832A1),
                            width: 1.5,
                          ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 48,
                              height: 48,
                              decoration: BoxDecoration(
                                color: context.c(0xF0E6F5),
                                shape: BoxShape.circle,
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                f.initials,
                                style: lwText(
                                  17,
                                  weight: FontWeight.w700,
                                  color: purple,
                                  height: 1.35,
                                ),
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    f.label.isEmpty ? f.fullName : f.label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: lwText(
                                      18,
                                      weight: FontWeight.w700,
                                      color: c.ink,
                                      height: 1.35,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    displayMsisdn(
                                      normaliseMsisdn(f.phone) ?? f.phone,
                                    ),
                                    style: lwText(
                                      16,
                                      color: c.ink,
                                      height: 1.35,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            LwSvg(
                              'icon_pencil',
                              width: 22,
                              height: 22,
                              color: purple,
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 18,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: context.c(0xFAFCFB),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: c.ink, width: 2),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "Contact's full name",
                            style: lwText(
                              13,
                              weight: FontWeight.w500,
                              color: c.ink,
                              height: 1.35,
                            ),
                          ),
                          const SizedBox(height: 2),
                          TextField(
                            controller: _name,
                            textCapitalization: TextCapitalization.words,
                            onChanged: (v) => setState(() => f.fullName = v),
                            style: lwText(18, color: c.ink, height: 1.35),
                            cursorColor: c.ink,
                            decoration: const InputDecoration(
                              isCollapsed: true,
                              border: InputBorder.none,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    Text(
                      'Enter the full name of the selected contact, not a nickname or “Mum”.',
                      style: lwText(14, color: purple, height: 1.35),
                    ),
                  ],
                  if (!has) ...[
                    const SizedBox(height: 14),
                    Center(
                      child: TextButton(
                        onPressed: _enterNumber,
                        child: Text(
                          'Enter phone number',
                          style: lwText(
                            15,
                            weight: FontWeight.w700,
                            color: purple,
                            height: 1.35,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 8),
              child: LwButton(
                label: 'Next',
                height: 60,
                fontSize: 18,
                onPressed: f.complete ? widget.onNext : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// FCE "Enter phone number" sheet.
Future<bool?> showEnterNumberSheet(BuildContext context, FamilyContact f) {
  final phone = TextEditingController(
    text: f.phone.isEmpty
        ? ''
        : displayMsisdn(normaliseMsisdn(f.phone) ?? f.phone),
  );
  final name = TextEditingController(text: f.fullName);
  return showModalBottomSheet<bool>(
    context: lwNavigatorKey.currentContext ?? context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: 520),
    backgroundColor: context.lw.sheet,
    barrierColor: context.lw.shade,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) {
        final ink = ctx.c(0x101814);
        final valid =
            normaliseMsisdn(phone.text) != null &&
            name.text.trim().split(RegExp(r'\s+')).length >= 2;
        final network = networkOf(phone.text);
        return Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 5,
                      decoration: BoxDecoration(
                        color: ctx.c(0xD9DFE3),
                        borderRadius: BorderRadius.circular(3),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Enter phone number',
                          style: lwText(
                            22,
                            weight: FontWeight.w700,
                            color: ink,
                            height: 1.3,
                          ),
                        ),
                      ),
                      LwPressable(
                        onTap: () => Navigator.of(ctx).pop(false),
                        child: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: ctx.c(0xF1F3F2),
                            shape: BoxShape.circle,
                          ),
                          alignment: Alignment.center,
                          child: LwSvg(
                            'icon_close_18',
                            width: 18,
                            height: 18,
                            color: ink,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Text(
                    'Phone number',
                    style: lwText(
                      14,
                      weight: FontWeight.w600,
                      color: ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    constraints: const BoxConstraints(minHeight: 56),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: const Color(0xFF7832A1),
                        width: 2,
                      ),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: phone,
                            autofocus: true,
                            keyboardType: TextInputType.phone,
                            inputFormatters: [
                              FilteringTextInputFormatter.allow(
                                RegExp(r'[0-9 +]'),
                              ),
                              LengthLimitingTextInputFormatter(16),
                            ],
                            onChanged: (_) => setState(() {}),
                            style: lwText(
                              18,
                              weight: FontWeight.w600,
                              color: ink,
                              height: 1.3,
                            ),
                            cursorColor: ink,
                            decoration: const InputDecoration(
                              isCollapsed: true,
                              border: InputBorder.none,
                              hintText: '07XX XXX XXX',
                            ),
                          ),
                        ),
                        if (network == MobileNetwork.mtn)
                          const MtnLogo(width: 35.2)
                        else if (network == MobileNetwork.airtel)
                          const AirtelLogo(width: 35.2),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    "Contact's full name",
                    style: lwText(
                      14,
                      weight: FontWeight.w600,
                      color: ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    constraints: const BoxConstraints(minHeight: 56),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: ctx.c(0xC9D2CD), width: 1.5),
                    ),
                    alignment: Alignment.centerLeft,
                    child: TextField(
                      controller: name,
                      textCapitalization: TextCapitalization.words,
                      onChanged: (_) => setState(() {}),
                      style: lwText(18, color: ink, height: 1.3),
                      cursorColor: ink,
                      decoration: const InputDecoration(
                        isCollapsed: true,
                        border: InputBorder.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    'Not a nickname or “Mum”.',
                    style: lwText(
                      13,
                      color: ctx.isDark
                          ? const Color(0xFFDCB0F4)
                          : const Color(0xFF7832A1),
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 14),
                  LwPressable(
                    onTap: valid
                        ? () {
                            f.phone = phone.text;
                            f.fullName = name.text.trim();
                            if (f.label.isEmpty) f.label = f.fullName;
                            Navigator.of(ctx).pop(true);
                          }
                        : null,
                    child: AnimatedOpacity(
                      duration: const Duration(milliseconds: 160),
                      opacity: valid ? 1 : 0.45,
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 58),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF7832A1),
                          borderRadius: BorderRadius.circular(29),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          'Save contact',
                          textAlign: TextAlign.center,
                          style: lwText(
                            17,
                            weight: FontWeight.w700,
                            color: Colors.white,
                            height: 1.3,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
}
