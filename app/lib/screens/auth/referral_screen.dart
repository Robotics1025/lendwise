import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/auth_flow.dart';

/// OB2b "enter referral code", OB2c "referral example entered".
///
/// Empty field: "Skip for now". Once a code is typed: "Apply code", which
/// saves it and returns to the phone screen (OB2d).
class ReferralScreen extends StatefulWidget {
  const ReferralScreen({super.key, required this.flow, required this.onDone});

  final AuthFlow flow;
  final VoidCallback onDone;

  @override
  State<ReferralScreen> createState() => _ReferralScreenState();
}

class _ReferralScreenState extends State<ReferralScreen> {
  late final _code = TextEditingController(text: widget.flow.referralCode);

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final normalized = _code.text.trim().replaceAll(RegExp(r'[\s+]'), '');
    final tooShort = normalized.isNotEmpty && normalized.length < 3;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: context.isDark
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: c.page,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(20, 6, 20, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      LwPressable(
                        onTap: widget.onDone,
                        child: Container(
                          constraints: const BoxConstraints(
                            minWidth: 64,
                            minHeight: 42,
                          ),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: c.surface,
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: Center(
                            widthFactor: 1,
                            heightFactor: 1,
                            child: Text(
                              'Back',
                              style: lwText(15, weight: FontWeight.w700, color: c.ink),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 27),
                      Text(
                        'Referral code',
                        style: lwText(27, weight: FontWeight.w700, color: c.ink),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'Enter a friend’s LendWise invite code (e.g. LW-7K4M9P). This step is optional.',
                        style: lwText(15, color: c.inkSoft),
                      ),
                      const SizedBox(height: 32),
                      Container(
                        constraints: const BoxConstraints(minHeight: 59),
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: BorderRadius.circular(17),
                          border: Border.all(
                            color: context.isDark
                                ? const Color(0xFF494050)
                                : const Color(0xFFDACFE0),
                          ),
                        ),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 15,
                          vertical: 10,
                        ),
                        alignment: Alignment.centerLeft,
                        child: TextField(
                          controller: _code,
                          autofocus: widget.flow.referralCode == null,
                          textCapitalization: TextCapitalization.characters,
                          onChanged: (_) => setState(() {}),
                          inputFormatters: [
                            FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9\- ]')),
                            LengthLimitingTextInputFormatter(32),
                          ],
                          style: lwText(17, weight: FontWeight.w500, color: c.ink),
                          cursorColor: c.ink,
                          decoration: InputDecoration(
                            isCollapsed: true,
                            border: InputBorder.none,
                            hintText: 'e.g. LW-7K4M9P',
                            hintStyle: lwText(
                              17,
                              weight: FontWeight.w500,
                              color: c.inkSoft,
                            ),
                          ),
                        ),
                      ),
                      if (tooShort) ...[
                        const SizedBox(height: 10),
                        Text(
                          'Invite code must be at least 3 characters.',
                          style: lwText(13, color: c.inkSoft),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 22),
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 200),
                  child: normalized.isEmpty
                      ? LwButton(
                          key: const ValueKey('skip'),
                          label: 'Skip for now',
                          kind: LwButtonKind.secondary,
                          height: 49,
                          onPressed: () {
                            widget.flow.setReferral(null);
                            widget.onDone();
                          },
                        )
                      : LwButton(
                          key: const ValueKey('apply'),
                          label: 'Apply code',
                          height: 49,
                          onPressed: tooShort
                              ? null
                              : () {
                                  widget.flow.setReferral(normalized);
                                  widget.onDone();
                                },
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
