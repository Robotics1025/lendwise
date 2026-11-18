import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../notifications/push_prompt.dart';
import 'application_processing_screen.dart';

class LoanOfferRequest {
  final Map<String, dynamic> product;
  final Map<String, dynamic> terms;
  final Map<String, dynamic> quote;
  const LoanOfferRequest(this.product, this.terms, this.quote);
}

/// Loan purposes the borrower picks from; the label is sent as the application purpose.
/// Each has its own picture in assets/illustrations.
const loanPurposes = [
  ('Personal', 'assets/illustrations/purpose_personal.svg'),
  ('Business', 'assets/illustrations/purpose_business.svg'),
  ('School fees', 'assets/illustrations/purpose_school_fees.svg'),
  ('Medical', 'assets/illustrations/purpose_medical.svg'),
  ('Buy goods', 'assets/illustrations/purpose_buy_goods.svg'),
  ('Emergency', 'assets/illustrations/purpose_emergency.svg'),
];

enum _Step { purpose, plan, agreement }

/// Why the loan, the repayment plan, then the pre-agreement statement. Staff still decide
/// every application; income answers are not asked here (ADR 0014).
class LoanOfferScreen extends StatefulWidget {
  final AppState appState;
  final LoanOfferRequest request;
  const LoanOfferScreen({
    super.key,
    required this.appState,
    required this.request,
  });
  @override
  State<LoanOfferScreen> createState() => _LoanOfferScreenState();
}

class _LoanOfferScreenState extends State<LoanOfferScreen> {
  late Map<String, dynamic> _terms = widget.request.terms;
  late Map<String, dynamic> _quote = widget.request.quote;
  _Step _step = _Step.purpose;
  String? _purpose;
  bool _busy = false;
  String? _sentId;
  String? _error;

  String _date(String raw) {
    final parts = raw.substring(0, 10).split('-');
    return parts.length == 3 ? '${parts[2]}/${parts[1]}/${parts[0]}' : raw;
  }

  String get _dueDate {
    final instalments = (_quote['instalments'] as List?) ?? const [];
    return _date(
      instalments.isEmpty
          ? '${_quote['first_due_date']}'
          : '${(instalments.last as Map)['due_date']}',
    );
  }

  String get _today {
    final now = DateTime.now();
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(now.day)}/${two(now.month)}/${now.year}';
  }

  List<int> get _allowedTerms =>
      ((widget.request.product['allowed_terms'] as List?) ?? const [])
          .cast<int>();

  String get _unit => '${widget.request.product['term_unit'] ?? 'day'}';

  String _termLabel(int term) => '$term ${term == 1 ? _unit : '${_unit}s'}';

  /// Re-quotes the loan for [term]; the summary updates when the quote returns.
  Future<void> _setTerm(int term) async {
    if (term == _terms['term'] || _busy) return;
    await _run(() async {
      final terms = {..._terms, 'term': term};
      final quote = await widget.appState.api.request(
        'POST',
        '/v1/loan-quotes',
        body: terms,
      );
      if (mounted) {
        setState(() {
          _terms = terms;
          _quote = (quote as Map).cast<String, dynamic>();
        });
      }
    });
  }

  /// The allowed term before or after the current one, or null at either end.
  int? _neighbour(int step) {
    final terms = _allowedTerms;
    final i = terms.indexOf(_terms['term'] as int? ?? -1);
    final j = i + step;
    return i < 0 || j < 0 || j >= terms.length ? null : terms[j];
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

  Future<void> _submit() async {
    await _run(() async {
      final state = widget.appState;
      final created = await state.api.request(
        'POST',
        '/v1/loan-applications',
        idempotent: true,
        body: {
          ..._terms,
          'currency': widget.request.product['currency'],
          'applicant': {'purpose': _purpose},
        },
      );
      await state.refreshDashboard();
      if (!mounted) return;
      setState(() => _sentId = '${(created as Map)['id']}');
      unawaited(maybeAskForPush(context, state));
    });
  }

  void _back() {
    setState(() => _error = null);
    switch (_step) {
      case _Step.purpose:
        context.pop();
      case _Step.plan:
        setState(() => _step = _Step.purpose);
      case _Step.agreement:
        setState(() => _step = _Step.plan);
    }
  }

  Widget _title(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 22),
    child: Text(
      text,
      style: TextStyle(
        color: context.lw.text,
        fontSize: 26,
        fontWeight: FontWeight.w700,
      ),
    ),
  );

  Widget _purposes() => ListView(
    padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
    children: [
      _title('Why do you want a loan?'),
      for (final (i, (label, art)) in loanPurposes.indexed)
        Appear(
          delay: 50 * i,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: _purposeRow(label, art),
          ),
        ),
    ],
  );

  Widget _purposeRow(String label, String art) {
    final chosen = _purpose == label;
    return Material(
      color: chosen
          ? context.lw.brandMint.withValues(alpha: 0.14)
          : context.lw.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(
          color: chosen ? context.lw.brandGreenText : context.lw.surfaceRaised,
          width: chosen ? 2 : 1.5,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => setState(() {
          _purpose = label;
          _step = _Step.plan;
        }),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 10, 14, 10),
          child: Row(
            children: [
              if (chosen) ...[
                Icon(
                  LucideIcons400.circleCheck,
                  color: context.lw.brandGreenText,
                  size: 22,
                ),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    color: chosen ? context.lw.brandGreenText : context.lw.text,
                    fontSize: 17,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              SvgPicture.asset(
                art,
                width: 50,
                height: 50,
                excludeFromSemantics: true,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _line(String label, String value, {bool strong = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 9),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          flex: 4,
          child: Text(
            label,
            style: TextStyle(color: context.lw.textMuted, fontSize: 16),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          flex: 6,
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 16,
              fontWeight: strong ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
        ),
      ],
    ),
  );

  Widget _roundButton(
    IconData icon,
    String tooltip,
    VoidCallback? onTap, {
    bool filled = false,
  }) => Tooltip(
    message: tooltip,
    child: Material(
      color: filled && onTap != null
          ? context.lw.brandGreenText
          : context.lw.surfaceRaised,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(
          width: 56,
          height: 56,
          child: Icon(
            icon,
            color: filled && onTap != null
                ? Colors.white
                : onTap == null
                ? context.lw.textMuted.withValues(alpha: 0.4)
                : context.lw.text,
          ),
        ),
      ),
    ),
  );

  /// A value that rolls up when it changes.
  Widget _rolling(String text, TextStyle style) => AnimatedSwitcher(
    duration: const Duration(milliseconds: 260),
    transitionBuilder: (child, animation) => FadeTransition(
      opacity: animation,
      child: SlideTransition(
        position: Tween(
          begin: const Offset(0, 0.35),
          end: Offset.zero,
        ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOut)),
        child: child,
      ),
    ),
    child: Text(text, key: ValueKey(text), style: style),
  );

  Widget _plan() {
    final fees = ((_quote['fees'] as List?) ?? const [])
        .cast<Map<String, dynamic>>();
    final term = _terms['term'] as int? ?? 0;
    final terms = _allowedTerms;
    final fewer = _neighbour(-1);
    final more = _neighbour(1);
    final muted = context.lw.textMuted;
    return ListView(
      padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
      children: [
        _title('Repayment plan'),
        Text(
          'How many ${_unit}s do you need? '
          'For ${shillings(_quote['principal'])}.',
          style: TextStyle(color: muted, fontSize: 15),
        ),
        const SizedBox(height: 18),
        Row(
          children: [
            _roundButton(
              LucideIcons400.minus,
              'Fewer ${_unit}s',
              fewer == null || _busy ? null : () => _setTerm(fewer),
            ),
            Expanded(
              child: Column(
                children: [
                  _rolling(
                    '$term',
                    TextStyle(
                      color: context.lw.text,
                      fontSize: 64,
                      fontWeight: FontWeight.w800,
                      height: 1.05,
                    ),
                  ),
                  Text(
                    term == 1 ? _unit : '${_unit}s',
                    style: TextStyle(color: muted, fontSize: 16),
                  ),
                ],
              ),
            ),
            _roundButton(
              LucideIcons400.plus,
              'More ${_unit}s',
              more == null || _busy ? null : () => _setTerm(more),
              filled: true,
            ),
          ],
        ),
        const SizedBox(height: 18),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 10,
          runSpacing: 10,
          children: [
            for (final option in terms)
              ChoiceChip(
                label: Text(_termLabel(option)),
                selected: option == term,
                showCheckmark: false,
                onSelected: _busy ? null : (_) => _setTerm(option),
                selectedColor: context.lw.brandMint.withValues(alpha: 0.2),
                labelStyle: TextStyle(
                  color: option == term
                      ? context.lw.brandGreenText
                      : context.lw.text,
                  fontWeight: FontWeight.w600,
                ),
                side: BorderSide(
                  color: option == term
                      ? context.lw.brandGreenText
                      : context.lw.surfaceRaised,
                ),
                shape: const StadiumBorder(),
              ),
          ],
        ),
        const SizedBox(height: 22),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: context.lw.surfaceRaised,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('You repay', style: TextStyle(color: muted, fontSize: 13)),
              const SizedBox(height: 2),
              _rolling(
                shillings(_quote['total_repayable']),
                TextStyle(
                  color: context.lw.text,
                  fontSize: 30,
                  fontWeight: FontWeight.w800,
                ),
              ),
              Text(
                'by $_dueDate',
                style: TextStyle(
                  color: context.lw.brandGreenText,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Divider(height: 26, color: muted.withValues(alpha: 0.25)),
              _line('Amount you get', shillings(_quote['principal'])),
              _line('Interest', shillings(_quote['total_interest'])),
              if (fees.isEmpty) _line('Fees', 'None'),
              for (final fee in fees)
                _line('${fee['name']}', shillings(fee['amount'])),
              const SizedBox(height: 6),
              Text(
                'Pay any amount, any time before this date.',
                style: TextStyle(color: muted, fontSize: 13),
              ),
            ],
          ),
        ),
        ErrorLine(_error),
        const SizedBox(height: 24),
        PrimaryButton(
          label: 'Next',
          busy: _busy,
          onPressed: () => setState(() {
            _error = null;
            _step = _Step.agreement;
          }),
        ),
      ],
    );
  }

  Widget _agreement() {
    final fees = ((_quote['fees'] as List?) ?? const [])
        .cast<Map<String, dynamic>>();
    final muted = context.lw.textMuted;
    return ListView(
      padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
      children: [
        _title('Pre-agreement statement'),
        Container(
          decoration: BoxDecoration(
            border: Border.all(color: context.lw.surfaceRaised, width: 2),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
                child: Column(
                  children: [
                    _line('Lender', 'LendWise'),
                    _line(
                      'Borrower',
                      widget.appState.currentUser.fullName.toUpperCase(),
                    ),
                    _line('Purpose', _purpose ?? ''),
                    _line('Application date', _today),
                    Divider(color: muted.withValues(alpha: 0.3)),
                    _line('Interest', shillings(_quote['total_interest'])),
                    for (final fee in fees)
                      _line('${fee['name']}', shillings(fee['amount'])),
                    _line(
                      'Amount you get',
                      shillings(
                        _quote['amount_received'] ?? _quote['principal'],
                      ),
                      strong: true,
                    ),
                    Divider(color: muted.withValues(alpha: 0.3)),
                    _line(
                      'Total to repay',
                      shillings(_quote['total_repayable']),
                      strong: true,
                    ),
                    _line('Repay by', _dueDate),
                  ],
                ),
              ),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: context.lw.surfaceRaised,
                  borderRadius: const BorderRadius.vertical(
                    bottom: Radius.circular(14),
                  ),
                ),
                child: Column(
                  children: [
                    Text(
                      'Interest is ${_quote['monthly_interest_rate']}% a month '
                      '(${_quote['annual_interest_rate']}% a year). '
                      'Late payment charges are set out in the loan agreement.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: muted, height: 1.4),
                    ),
                    TextButton(
                      onPressed: () => context.push('/legal/loan-agreement'),
                      child: const Text('Read the loan agreement'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        ErrorLine(_error),
        const SizedBox(height: 24),
        PrimaryButton(label: 'Confirm', busy: _busy, onPressed: _submit),
        const SizedBox(height: 12),
        Text(
          'By confirming you apply for this loan. Our team reviews every application.',
          textAlign: TextAlign.center,
          style: TextStyle(color: muted),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final sent = _sentId;
    if (sent != null) {
      return ApplicationProcessingScreen(
        appState: widget.appState,
        applicationId: sent,
      );
    }
    return PopScope(
      canPop: _step == _Step.purpose,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: Scaffold(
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
            IconButton(
              tooltip: 'Close',
              icon: Icon(LucideIcons400.x, color: context.lw.text),
              onPressed: () => context.go('/dashboard/home'),
            ),
          ],
        ),
        body: SafeArea(
          child: Appear(
            key: ValueKey(_step),
            child: switch (_step) {
              _Step.purpose => _purposes(),
              _Step.plan => _plan(),
              _Step.agreement => _agreement(),
            },
          ),
        ),
      ),
    );
  }
}
