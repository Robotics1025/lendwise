import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/screens/about/about_you_screens.dart';
import 'package:lendwise_mobile/screens/about/family_contact_screen.dart';
import 'package:lendwise_mobile/screens/verify/id_details_screen.dart';
import 'package:lendwise_mobile/screens/verify/id_photo_screens.dart';
import 'package:lendwise_mobile/screens/verify/payout_address_screens.dart';
import 'package:lendwise_mobile/screens/verify/verify_intro_screens.dart';
import 'package:lendwise_mobile/screens/verify/verify_result_screens.dart';
import 'package:lendwise_mobile/screens/verify/verify_status_screen.dart';
import 'package:lendwise_mobile/screens/account/account_screens.dart';
import 'package:lendwise_mobile/screens/account/level_screen.dart';
import 'package:lendwise_mobile/screens/help/help_screens.dart';
import 'package:lendwise_mobile/screens/help/live_chat_screen.dart';
import 'package:lendwise_mobile/screens/checks/check_status_screen.dart';
import 'package:lendwise_mobile/screens/borrow/offer_screens.dart';
import 'package:lendwise_mobile/screens/loans/loans_screens.dart';
import 'package:lendwise_mobile/screens/repay/repay_sheet.dart';
import 'package:lendwise_mobile/screens/repay/celebration_screen.dart';

/// Onboarding screens rendered at the Figma frame size, light mode, for a
/// side-by-side check against the K, Q and FC frames. Run with --update-goldens.
void main() {
  setUpAll(() async {
    final font = FontLoader('DM Sans')
      ..addFont(Future.value(
          ByteData.sublistView(File('assets/fonts/DMSans.ttf').readAsBytesSync())));
    await font.load();
  });

  Future<void> shoot(WidgetTester t, String name, Widget screen, {Future<void> Function(WidgetTester)? before}) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    t.view.padding = const FakeViewPadding(top: 54 * 2, bottom: 34 * 2);
    await t.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: lwTheme(Brightness.light),
      home: screen,
    ));
    await t.pump(const Duration(seconds: 2));
    if (before != null) await before(t);
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('audit/$name.png'));
    await t.pumpWidget(const SizedBox());
    t.view.reset();
  }

  void n() {}
  final answers = <String, String>{};

  final sending = Loan(reference: '8c1f2a90-1234-4abc-9def-000000000001', amount: 50000, interest: 583, repaid: 0,
      dueDate: DateTime(2026, 12, 7), startDate: DateTime(2026, 11, 23), payoutLabel: 'Airtel 0700 000 001',
      purpose: 'School fees', stage: LoanStage.sending);
  testWidgets('L0 sending', (t) => shoot(t, 'l0_sending', MyLoansScreen(loans: [sending], onPay: (_) {}, onDetails: (_) {})));
  testWidgets('L2 sending', (t) => shoot(t, 'l2_sending', LoanDetailScreen(loan: sending, onBack: n, onAgreement: n,
      onStatement: n, onRepay: n)));
  testWidgets('R2 celebrate', (t) => shoot(t, 'r2_celebrate', PaymentCelebrationScreen(paid: 50583, left: 0,
      loanClosed: true, levelBefore: 1, levelAfter: 2, limitAfter: 200000, onDone: n), before: (t) async {
    await t.pump(const Duration(milliseconds: 3200)); await t.pump(const Duration(milliseconds: 1500));
  }));
  testWidgets('R1 repay', (t) => shoot(t, 'r1_repay', Builder(builder: (ctx) => Scaffold(body: Center(child: TextButton(
      onPressed: () => showRepaySheet(ctx, leftToRepay: 50583, dueNow: 12646, dueDate: DateTime(2026, 11, 30),
          ownNumber: '+256700000001', gateway: DevRepayGateway()),
      child: const Text('open'))))), before: (t) async {
    await t.tap(find.text('open'));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
  }));
  testWidgets('O3 accept', (t) async {
    final offer = LoanOffer(amount: 50000, interest: 583, dueDate: DateTime(2026, 12, 7),
        payoutLabel: 'Airtel 0700 000 001', network: 'Airtel', expiresAt: DateTime(2026, 11, 30, 18, 10));
    await shoot(t, 'o3_accept', Builder(builder: (ctx) => Scaffold(body: Center(child: TextButton(
        onPressed: () => showOfferSheet(ctx, title: 'Accept this loan?', body: '', confirm: 'Accept and get money',
            cancel: 'Go back', offer: offer),
        child: const Text('open'))))), before: (t) async {
      await t.tap(find.text('open'));
      await t.pump();
      await t.pump(const Duration(seconds: 1));
      expect(find.text('Accept this loan?'), findsOneWidget);
    });
  });
  testWidgets('B consent', (t) => shoot(t, 'b_consent', CheckStatusScreen(
      section: 'Loan request', icon: 'ac_doc', title: 'Allow a credit check?',
      body: 'LendWise will ask gnuGrid, a credit reference bureau, for a credit score to assess this loan request.',
      note: 'By continuing, you give LendWise permission to request your credit score for this application.',
      primary: 'Agree and send', onPrimary: n, secondary: 'Go back', onSecondary: n)));
  testWidgets('K0', (t) => shoot(t, 'k0', VerifyWhatYouNeedScreen(onBack: n, onHelp: n, onStart: n)));
  testWidgets('K0b', (t) => shoot(t, 'k0b', VerifyConsentScreen(onBack: n, onHelp: n, onPrivacy: n, onAgree: n)));
  testWidgets('ID1', (t) => shoot(t, 'id1', PhotoTipsScreen(onBack: n, onHelp: n, onReady: n)));
  testWidgets('K1', (t) => shoot(t, 'k1', IdCaptureScreen(
      title: 'Front of National ID', step: 1, prompt: 'Take a clear photo of the whole card.',
      onBack: n, onCaptured: (_) {}, useCamera: false)));
  testWidgets('K3', (t) => shoot(t, 'k3', IdDetailsScreen(
      details: IdDetails(surname: 'ATIM', givenName: 'RUTH', nin: 'CF93102102ABCD', cardNumber: '012345678',
          dateOfBirth: DateTime(1993, 10, 21), gender: Gender.female),
      prefilled: true, onBack: n, onContinue: n)));
  testWidgets('IS2', (t) => shoot(t, 'is2', GenderCheckScreen(
      details: IdDetails(nin: 'CM93102102ABCD', gender: Gender.female), onBack: n, onHelp: n, onSave: n)));
  testWidgets('K6', (t) => shoot(t, 'k6', PayoutNumberScreen(
      phone: '+256772123456', fullName: 'Ruth Atim', onBack: n, onContinue: n)));
  testWidgets('K7', (t) => shoot(t, 'k7', HomeAddressScreen(address: HomeAddress(), onBack: n, onContinue: n)));
  testWidgets('K8', (t) => shoot(t, 'k8', IdVerifiedScreen(onContinue: n)));
  testWidgets('Q1', (t) => shoot(t, 'q1', AboutYouScreen(
      page: AboutPages.homeAndFamily, step: 1, answers: answers, onBack: n, onNext: n)));
  testWidgets('Q2', (t) => shoot(t, 'q2', AboutYouScreen(
      page: AboutPages.workAndIncome, step: 2, answers: answers, onBack: n, onNext: n)));
  testWidgets('Q3', (t) => shoot(t, 'q3', AboutYouScreen(
      page: AboutPages.borrowing, step: 3, answers: answers, onBack: n, onNext: n)));
  testWidgets('FC1', (t) => shoot(t, 'fc1', FamilyContactScreen(
      contact: FamilyContact(), onBack: n, onHelp: n, onNext: n)));
  for (final st in VerifyStage.values) {
    testWidgets('status ${st.name}', (t) => shoot(t, 'status_${st.name}', VerifyStatusScreen(
        stage: st,
        submittedAt: st == VerifyStage.notStarted ? null : DateTime(2026, 11, 22, 21, 14),
        decidedAt: st == VerifyStage.verified || st == VerifyStage.rejected ? DateTime(2026, 11, 23, 9, 2) : null,
        onBack: n, onPrimary: n, onSecondary: n)));
  }
  testWidgets('A6', (t) => shoot(t, 'a6', PersonalDetailsScreen(
      fullName: 'Ruth Atim', dateOfBirth: '14 March 1996', nin: 'CF96014 •••• 2KA',
      phone: '0772 123 456', email: '', onBack: n, onChangePhoto: n, onCorrect: n, onEmail: n)));
  testWidgets('CL1 level 1', (t) => shoot(t, 'cl1_level1', MyLevelScreen(
      level: 1, progressToNext: 0, dueLabel: null, onBack: n, onRepay: n, onBorrow: n)));
  testWidgets('CL1 level 3', (t) => shoot(t, 'cl1_level3', MyLevelScreen(
      level: 3, progressToNext: 0.31, dueLabel: '31 Jan', onBack: n, onRepay: n)));
  testWidgets('S2 support chat', (t) => shoot(t, 's2_chat', SupportAssistantScreen(
      facts: const SupportFacts(limit: 100000, level: 1),
      userName: 'Joel Mugole',
      onBack: n, onTopics: n, onSeeLevel: n, onRepay: n, onAsk: (_) {}, startTopic: 'borrowing')));
  testWidgets('Live chat', (t) => shoot(t, 'live_chat', LiveChatScreen(
      userName: 'Joel Mugole', onBack: n, chat: _FakeChat())));
}

class _FakeChat implements LiveChat {
  @override
  Future<(String?, List<ChatLine>)> load() async => ('LW-7Q2K9A', [
        ChatLine(mine: true, text: 'Hi, my loan has not arrived yet.', at: DateTime(2026, 11, 23, 9, 2)),
        ChatLine(mine: false, from: 'LendWise', text: 'Thanks, we have your request. Our team usually replies within a few hours.', at: DateTime(2026, 11, 23, 9, 2)),
        ChatLine(mine: false, staff: true, from: 'Sarah Nakato', text: 'Hello Joel, I am checking your payout now.', at: DateTime(2026, 11, 23, 9, 14)),
      ]);
  @override
  Future<void> send(String text) async {}
}
