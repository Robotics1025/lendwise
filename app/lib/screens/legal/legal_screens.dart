import 'package:flutter/material.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

/// A legal page: title, version line, white section cards and a footnote.
class LegalDoc {
  const LegalDoc(this.title, this.subtitle, this.sections, {this.footnote});

  final String title;
  final String subtitle;
  final List<(String, String)> sections;
  final String? footnote;
}

/// The texts from LEG1–LEG4. Draft wording, marked for client and legal review.
abstract final class LegalDocs {
  static const privacy = LegalDoc('Privacy policy', 'Last updated 2 November 2026', [
    ('What we collect',
        'Your phone number, National ID details and photos, your selfie, your answers about income and work, and your loans and payments.'),
    ('Why we use it',
        'To confirm who you are, decide on your loan, send and collect money, and remind you about payments.'),
    ('Who we share it with',
        'The ID registry, a credit reference bureau, MTN, Airtel and our card provider, only as needed to give you the service.'),
    ('Your rights',
        'You can ask for a copy of your data, ask us to correct it, or close your account. Go to Settings › Privacy and your data.'),
  ], footnote: 'Draft text for review by the client and legal counsel.');

  static const terms = LegalDoc('Terms of service', 'Version 1 · draft for client and legal review', [
    ('Who can use LendWise',
        'You must be 18 or older, live in Uganda and hold a valid Ugandan National ID and a mobile money number in your own name.'),
    ('Your account',
        'Keep your PIN secret. You are responsible for activity on your account. Tell us at once if your phone is lost.'),
    ('Loans',
        'Every loan has its own loan agreement showing the amount, interest, total to repay and the repay-by date. You see it before you confirm.'),
    ('Repaying',
        'You can repay any amount at any time before the repay-by date, by MTN, Airtel or card. Paying on time can raise your level.'),
    ('If you pay late',
        'We remind you kindly. After 30 days late your level returns to 1. Late payment charges, if any, are in your loan agreement.'),
    ('Closing your account',
        'You can close your account from Settings once you have no open loan.'),
  ]);

  static const dataNotice = LegalDoc('Data protection notice', 'Version 1 · draft for client and legal review', [
    ('Under the Data Protection and Privacy Act, 2019',
        'LendWise Ltd collects and uses your personal data only for the purposes below, with your consent.'),
    ('What and why',
        'ID and selfie: to confirm who you are. Answers about you: to decide your limit. Loans and payments: to send and collect money and keep records.'),
    ('Who receives it',
        'The national ID registry, a licensed credit reference bureau, MTN, Airtel and our card provider, only as needed.'),
    ('How long we keep it',
        'For as long as the law requires for loan records, then it is deleted.'),
    ('Your rights',
        'Ask for a copy, ask for corrections, or ask us to delete your data from Settings › Privacy and your data. You can also complain to the Personal Data Protection Office.'),
    ('Contact', 'Data protection officer: [to be added].'),
  ], footnote: 'Draft text for review by the client and legal counsel.');

  /// B4a, the agreement as proposed before the borrower sends the request.
  static LegalDoc draftAgreement({
    required String borrower,
    required String phone,
    required int amount,
    required String payout,
    required double ratePercent,
    required int interest,
    required int fees,
    required DateTime dueDate,
  }) {
    final rate = ratePercent % 1 == 0 ? ratePercent.toStringAsFixed(0) : '$ratePercent';
    return LegalDoc('Loan agreement', 'Version 1 · draft for client and legal review', [
      ('Parties', 'LendWise Ltd (the lender) and $borrower (the borrower), $phone.'),
      ('The loan', 'Requested amount: UGX ${ugx(amount)}. Proposed payout to $payout.'),
      ('Cost',
          'Interest: $rate% a month on the amount borrowed, UGX ${ugx(interest)} for this request. Fees: ${fees == 0 ? 'none' : 'UGX ${ugx(fees)}'}. Total to repay: UGX ${ugx(amount + interest + fees)}.'),
      ('Repaying',
          'Proposed due date: ${shortDate(dueDate)}. You may pay any amount before then. Each payment lowers what you owe.'),
      ('Late payment',
          '[Late payment charges to be confirmed by the client.] After 30 days late your borrowing level returns to Level 1.'),
      ('Your rights',
          'You may ask questions or complain through Help in the app. [UMRA licence number and complaints contact to be added.]'),
    ], footnote: 'Figures in square brackets need client confirmation before launch.');
  }

  /// LEG3, filled with the borrower's loan.
  static LegalDoc agreement({
    required String borrower,
    required String phone,
    required int amount,
    required String payout,
    required DateTime sentOn,
    required double ratePercent,
    required int interest,
    required int fees,
    required DateTime dueDate,
  }) {
    final rate = ratePercent % 1 == 0 ? ratePercent.toStringAsFixed(0) : '$ratePercent';
    return LegalDoc('Loan agreement', 'Version 1 · draft for client and legal review', [
      ('Parties', 'LendWise Ltd (the lender) and $borrower (the borrower), $phone.'),
      ('The loan', 'Amount sent to you: UGX ${ugx(amount)}, to $payout, on ${shortDate(sentOn)}.'),
      ('Cost',
          'Interest: $rate% a month on the amount borrowed, UGX ${ugx(interest)} for this loan. Fees: ${fees == 0 ? 'none' : 'UGX ${ugx(fees)}'}. Total to repay: UGX ${ugx(amount + interest + fees)}.'),
      ('Repaying',
          'Repay by ${shortDate(dueDate)}. You may pay any amount at any time before then; every payment lowers what you owe.'),
      ('Late payment',
          '[Late payment charges to be confirmed by the client.] After 30 days late your borrowing level returns to Level 1.'),
      ('Your rights',
          'You may ask questions or complain through Help in the app. [UMRA licence number and complaints contact to be added.]'),
    ], footnote: 'Figures in square brackets need client confirmation before launch.');
  }
}

/// LEG1–LEG4.
class LegalScreen extends StatelessWidget {
  const LegalScreen({super.key, required this.doc, required this.onBack});

  final LegalDoc doc;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final ink = context.c(0x211A25);
    return Scaffold(
      backgroundColor: c.page,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
          children: [
            SizedBox(
              height: 44,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Semantics(
                      button: true,
                      label: 'Back',
                      child: LwPressable(
                        onTap: onBack,
                        child: Container(
                          width: 44,
                          height: 44,
                          decoration:
                              BoxDecoration(color: context.c(0xE9E5EC), shape: BoxShape.circle),
                          alignment: Alignment.center,
                          child: LwSvg('legal_back', width: 22, height: 22, color: ink),
                        ),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 50),
                    child: Text(doc.title,
                        textAlign: TextAlign.center,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: lwText(20, weight: FontWeight.w700, color: ink, height: 1.3)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(doc.subtitle,
                style: lwText(13,
                    weight: FontWeight.w500,
                    color: context.isDark ? const Color(0xFFD8A7F2) : const Color(0xFF6D2699),
                    height: 1.3)),
            for (final (title, body) in doc.sections) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title,
                        style: lwText(16, weight: FontWeight.w700, color: ink, height: 1.3)),
                    const SizedBox(height: 6),
                    Text(body,
                        style: lwText(14, color: context.c(0x544B5B), height: 1.3)),
                  ],
                ),
              ),
            ],
            if (doc.footnote != null) ...[
              const SizedBox(height: 12),
              Text(doc.footnote!, style: lwText(12, color: c.inkSoft, height: 1.3)),
            ],
          ],
        ),
      ),
    );
  }
}

