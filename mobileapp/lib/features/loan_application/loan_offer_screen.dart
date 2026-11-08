import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';

class LoanOfferRequest {
  final Map<String, dynamic> product;
  final Map<String, dynamic> terms;
  final Map<String, dynamic> quote;
  const LoanOfferRequest(this.product, this.terms, this.quote);
}

/// The repayment schedule and the final request. Staff still decide every application.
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
  String _source = 'salaried';
  final _weekly = TextEditingController();
  final _purpose = TextEditingController();
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _income.dispose();
    _existing.dispose();
    _weekly.dispose();
    _purpose.dispose();
    super.dispose();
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
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final state = widget.appState;
      await state.api.request(
        'POST',
        '/v1/loan-applications',
        idempotent: true,
        body: {
          ...widget.request.terms,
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
      if (mounted) setState(() => _sent = true);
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

  Widget _cell(String label, String value, {bool strong = false}) => Column(
    children: [
      Text(label, style: TextStyle(color: context.lw.text, fontSize: 15)),
      const SizedBox(height: 4),
      Text(
        value,
        style: TextStyle(
          color: context.lw.text,
          fontSize: strong ? 17 : 15,
          fontWeight: FontWeight.w700,
        ),
      ),
    ],
  );

  Widget _row(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: context.lw.text)),
        Text(
          value,
          style: TextStyle(color: context.lw.text, fontWeight: FontWeight.w700),
        ),
      ],
    ),
  );

  Widget _card(List<Widget> children) => Container(
    decoration: BoxDecoration(
      border: Border.all(color: context.lw.textMuted.withValues(alpha: 0.5)),
      borderRadius: BorderRadius.circular(28),
    ),
    child: Column(children: children),
  );

  Widget _divider() => Divider(height: 1, color: context.lw.surfaceRaised);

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
    final quote = widget.request.quote;
    final instalments = (quote['instalments'] as List)
        .cast<Map<String, dynamic>>();
    final today = DateTime.now().toIso8601String().substring(0, 10);
    return FormPage(
      onBack: () => context.pop(),
      children: [
        _card([
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _cell('Loan amount:', shillings(quote['amount_received'])),
                _cell(
                  'Amount due:',
                  shillings(quote['total_repayable']),
                  strong: true,
                ),
                _cell('Issue date:', today),
              ],
            ),
          ),
        ]),
        const SizedBox(height: 24),
        const SectionHeading('Repayment'),
        for (final (index, item) in instalments.indexed) ...[
          _card([
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 8),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _cell('Instalment:', '${index + 1}'),
                  _cell('Amount due:', shillings(item['amount']), strong: true),
                  _cell('Due date:', '${item['due_date']}'),
                ],
              ),
            ),
            _divider(),
            _row('Principal:', shillings(item['principal'])),
            _divider(),
            _row('Interest:', shillings(item['interest'])),
            _divider(),
            _row('Total:', shillings(item['amount'])),
          ]),
          const SizedBox(height: 14),
        ],
        const SizedBox(height: 12),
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
  }
}
