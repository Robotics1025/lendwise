import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../notifications/push_prompt.dart';

class LoanOfferRequest {
  final Map<String, dynamic> product;
  final Map<String, dynamic> terms;
  final Map<String, dynamic> quote;
  const LoanOfferRequest(this.product, this.terms, this.quote);
}

/// The repayment plan, then the last questions. Staff still decide every application.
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
  final _income = TextEditingController();
  final _existing = TextEditingController(text: '0');
  final _weekly = TextEditingController();
  final _purpose = TextEditingController();
  late Map<String, dynamic> _terms = widget.request.terms;
  late Map<String, dynamic> _quote = widget.request.quote;
  String _source = 'salaried';
  bool _asking = false;
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    for (final controller in [_income, _existing, _weekly, _purpose]) {
      controller.dispose();
    }
    super.dispose();
  }

  String get _dueDate {
    final instalments = (_quote['instalments'] as List?) ?? const [];
    final raw = instalments.isEmpty
        ? '${_quote['first_due_date']}'
        : '${(instalments.last as Map)['due_date']}';
    final parts = raw.substring(0, 10).split('-');
    return parts.length == 3 ? '${parts[2]}/${parts[1]}/${parts[0]}' : raw;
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
                  ? Icon(LucideIcons300.check, color: context.lw.brandGreenText)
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
    final whole = RegExp(r'^\d+$');
    if (!whole.hasMatch(_income.text.trim()) ||
        !whole.hasMatch(_existing.text.trim()) ||
        !whole.hasMatch(_weekly.text.trim()) ||
        _purpose.text.trim().isEmpty) {
      setState(() => _error = 'Please answer the questions above.');
      return;
    }
    await _run(() async {
      final state = widget.appState;
      await state.api.request(
        'POST',
        '/v1/loan-applications',
        idempotent: true,
        body: {
          ..._terms,
          'currency': widget.request.product['currency'],
          'applicant': {
            'income_source': _source,
            'monthly_income': _income.text.trim(),
            'existing_loans': _existing.text.trim(),
            'purpose': _purpose.text.trim(),
            'weekly_affordable_repayment': _weekly.text.trim(),
          },
        },
      );
      await state.refreshDashboard();
      if (!mounted) return;
      setState(() => _sent = true);
      unawaited(maybeAskForPush(context, state));
    });
  }

  Widget _line(String label, String value, {bool strong = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 9),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(color: context.lw.text, fontSize: 16),
          ),
        ),
        Text(
          value,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 16,
            fontWeight: strong ? FontWeight.w700 : FontWeight.w500,
          ),
        ),
      ],
    ),
  );

  Widget _plan() {
    final fees = ((_quote['fees'] as List?) ?? const [])
        .cast<Map<String, dynamic>>();
    return ListView(
      padding: const EdgeInsets.all(22),
      children: [
        Text(
          'Repayment Plan',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 26,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            border: Border.all(color: context.lw.surfaceRaised, width: 2),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              InkWell(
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
                          LucideIcons300.pencil,
                          size: 16,
                          color: context.lw.brandGreenText,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              Column(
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
                LucideIcons300.clock,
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
            _asking = true;
          }),
        ),
      ],
    );
  }

  Widget _questions() => ListView(
    padding: const EdgeInsets.all(22),
    children: [
      const SectionHeading('A few questions'),
      DropdownButtonFormField<String>(
        initialValue: _source,
        dropdownColor: context.lw.surfaceRaised,
        style: TextStyle(color: context.lw.text, fontSize: 18),
        decoration: InputDecoration(
          labelText: 'Main income source',
          filled: false,
          labelStyle: TextStyle(color: context.lw.textMuted),
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 22,
            vertical: 20,
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(34),
            borderSide: BorderSide(color: context.lw.textMuted),
          ),
        ),
        items: [
          for (final option in const [
            'salaried',
            'business',
            'farming',
            'casual',
            'other',
          ])
            DropdownMenuItem(value: option, child: Text(option)),
        ],
        onChanged: (value) => setState(() => _source = value!),
      ),
      const SizedBox(height: 20),
      PillField(
        controller: _income,
        hint: 'Monthly income (UGX)',
        keyboardType: TextInputType.number,
      ),
      const SizedBox(height: 20),
      PillField(
        controller: _existing,
        hint: 'Other loans you owe now (UGX)',
        keyboardType: TextInputType.number,
      ),
      const SizedBox(height: 20),
      PillField(
        controller: _weekly,
        hint: 'What you can repay each week (UGX)',
        keyboardType: TextInputType.number,
      ),
      const SizedBox(height: 20),
      PillField(controller: _purpose, hint: 'What the loan is for'),
      ErrorLine(_error),
      const SizedBox(height: 24),
      PrimaryButton(label: 'GET LOAN', busy: _busy, onPressed: _submit),
      const SizedBox(height: 12),
      Text(
        'By tapping GET LOAN you apply for this loan. Our team reviews every application.',
        textAlign: TextAlign.center,
        style: TextStyle(color: context.lw.textMuted),
      ),
    ],
  );

  @override
  Widget build(BuildContext context) {
    if (_sent) {
      return WaitingPage(
        title: 'Your application is with our team',
        body: 'You will see the decision in My applications. This is not yet an approval.',
        action: PrimaryButton(
          label: 'VIEW APPLICATIONS',
          onPressed: () => context.go('/dashboard/menu/applications'),
        ),
      );
    }
    return Scaffold(
      backgroundColor: context.lw.surface,
      appBar: AppBar(
        backgroundColor: context.lw.surface,
        surfaceTintColor: Colors.transparent,
        automaticallyImplyLeading: false,
        leading: IconButton(
          tooltip: 'Back',
          icon: Icon(LucideIcons300.arrowLeft, color: context.lw.text),
          onPressed: () {
            if (_asking) {
              setState(() => _asking = false);
            } else {
              context.pop();
            }
          },
        ),
        actions: [
          IconButton(
            tooltip: 'Close',
            icon: Icon(LucideIcons300.x, color: context.lw.text),
            onPressed: () => context.go('/dashboard/home'),
          ),
        ],
      ),
      body: SafeArea(
        child: Appear(
          key: ValueKey(_asking),
          child: _asking ? _questions() : _plan(),
        ),
      ),
    );
  }
}
