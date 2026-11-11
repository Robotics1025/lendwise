import 'dart:async';

import 'package:flutter/material.dart';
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
const loanPurposes = [
  ('Personal', LucideIcons400.user),
  ('Business', LucideIcons400.briefcase),
  ('School fees', LucideIcons400.graduationCap),
  ('Medical', LucideIcons400.stethoscope),
  ('Buy goods', LucideIcons400.shoppingBag),
  ('Emergency', LucideIcons400.siren),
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

  Future<void> _chooseTerm() async {
    final product = widget.request.product;
    final unit = product['term_unit'];
    final term = await showBlurSheet<int>(
      context,
      builder: (sheet) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Repay in',
            style: TextStyle(
              color: context.lw.text,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          ),
          for (final option in (product['allowed_terms'] as List).cast<int>())
            ListTile(
              contentPadding: EdgeInsets.zero,
              textColor: context.lw.text,
              title: Text('$option ${unit}s'),
              trailing: option == _terms['term']
                  ? Icon(LucideIcons400.check, color: context.lw.brandGreenText)
                  : null,
              onTap: () => Navigator.of(sheet).pop(option),
            ),
        ],
      ),
    );
    if (term == null || term == _terms['term']) return;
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
      for (final (label, icon) in loanPurposes)
        Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Material(
            color: context.lw.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(
                color: _purpose == label
                    ? context.lw.brandMint
                    : context.lw.surfaceRaised,
                width: 2,
              ),
            ),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => setState(() {
                _purpose = label;
                _step = _Step.plan;
              }),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 22,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        label,
                        style: TextStyle(
                          color: context.lw.text,
                          fontSize: 18,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: context.lw.brandMint.withValues(alpha: 0.16),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(icon, color: context.lw.brandGreenText),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
    ],
  );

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

  Widget _plan() {
    final fees = ((_quote['fees'] as List?) ?? const [])
        .cast<Map<String, dynamic>>();
    return ListView(
      padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
      children: [
        _title('Repayment plan'),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            border: Border.all(color: context.lw.surfaceRaised, width: 2),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: InkWell(
                    onTap: _busy ? null : _chooseTerm,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Repayment date',
                          style: TextStyle(color: context.lw.textMuted),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Text(
                              _dueDate,
                              style: TextStyle(
                                color: context.lw.text,
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Icon(
                              LucideIcons400.pencil,
                              size: 16,
                              color: context.lw.brandGreenText,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerRight,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        'Amount to repay',
                        style: TextStyle(color: context.lw.textMuted),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        shillings(_quote['total_repayable']),
                        style: TextStyle(
                          color: context.lw.text,
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: context.lw.brandMint.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Icon(
                LucideIcons400.clock,
                color: context.lw.brandGreenText,
                size: 20,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'You can repay any time before this date.',
                  style: TextStyle(color: context.lw.brandGreenText),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: context.lw.surfaceRaised,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            children: [
              _line('Loan amount', shillings(_quote['principal'])),
              _line('Interest', shillings(_quote['total_interest'])),
              for (final fee in fees)
                _line('${fee['name']}', shillings(fee['amount'])),
              Divider(color: context.lw.textMuted.withValues(alpha: 0.3)),
              _line(
                'Amount to repay',
                shillings(_quote['total_repayable']),
                strong: true,
              ),
            ],
          ),
        ),
        ErrorLine(_error),
        const SizedBox(height: 28),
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
