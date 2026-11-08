import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/models/user_model.dart';
import '../../providers/app_state.dart';
import 'loan_offer_screen.dart';

/// Amount and duration sliders, with the server's total updating live.
class LoanAmountScreen extends StatefulWidget {
  final AppState appState;
  const LoanAmountScreen({super.key, required this.appState});
  @override
  State<LoanAmountScreen> createState() => _LoanAmountScreenState();
}

class _LoanAmountScreenState extends State<LoanAmountScreen> {
  Map<String, dynamic>? _product;
  Map<String, dynamic>? _quote;
  double _amount = 0;
  double _min = 0;
  double _max = 0;
  int _termIndex = 0;
  bool _loading = true;
  String? _error;
  Timer? _debounce;
  int _quoteRun = 0;

  List<int> get _terms => (_product!['allowed_terms'] as List).cast<int>();
  int get _term => _terms[_termIndex];
  String get _unit => '${_product!['term_unit']}s';
  static const _step = 1000.0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final state = widget.appState;
      await state.refreshDashboard();
      final data = await state.api.request(
        'GET',
        '/v1/loan-products/published',
      );
      final products = (data as List).cast<Map<String, dynamic>>();
      if (!mounted) return;
      if (products.isEmpty) {
        setState(() {
          _loading = false;
          _error = 'No loans are available right now.';
        });
        return;
      }
      final product = products.firstWhere(
        (item) => item['term_unit'] == 'day',
        orElse: () => products.first,
      );
      final min = double.parse('${product['min_amount']}');
      var max = double.parse('${product['max_amount']}');
      final limit = double.tryParse(state.borrowingLimit ?? '');
      if (limit != null && limit < max) max = limit;
      setState(() {
        _product = product;
        _min = min;
        _max = max;
        _amount = max;
        _termIndex = (product['allowed_terms'] as List).length - 1;
        _loading = false;
      });
      if (max >= min) _requestQuote();
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = error.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Check your connection and try again.';
        });
      }
    }
  }

  Map<String, dynamic> get _request => {
    'product_id': _product!['product_id'],
    'product_version': _product!['version'],
    'amount': _amount.round().toString(),
    'term': _term,
    'term_unit': _product!['term_unit'],
  };

  void _changed() {
    setState(() => _quote = null);
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), _requestQuote);
  }

  Future<void> _requestQuote() async {
    final run = ++_quoteRun;
    try {
      final data = await widget.appState.api.request(
        'POST',
        '/v1/loan-quotes',
        body: _request,
      );
      if (mounted && run == _quoteRun) {
        setState(() {
          _quote = data as Map<String, dynamic>;
          _error = null;
        });
      }
    } on ApiException catch (error) {
      if (mounted && run == _quoteRun) setState(() => _error = error.message);
    } catch (_) {
      if (mounted && run == _quoteRun) {
        setState(() => _error = 'Check your connection and try again.');
      }
    }
  }

  void _getOffer() {
    if (widget.appState.currentUser.kycStatus != KycStatus.verified) {
      context.push('/kyc/documents');
      return;
    }
    context.push(
      '/loan/offer',
      extra: LoanOfferRequest(_product!, _request, _quote!),
    );
  }

  Widget _figure(String label, String value, String note) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: TextStyle(color: context.lw.text, fontSize: 15)),
      const SizedBox(height: 4),
      Text(
        value,
        style: TextStyle(
          color: context.lw.text,
          fontSize: 32,
          fontWeight: FontWeight.w700,
        ),
      ),
      Text(note, style: TextStyle(color: context.lw.textMuted, fontSize: 14)),
    ],
  );

  Widget _slider({
    required double value,
    required double min,
    required double max,
    required int divisions,
    required String label,
    required ValueChanged<double> changed,
  }) => SliderTheme(
    data: SliderThemeData(
      trackHeight: 20,
      activeTrackColor: context.lwPrimary,
      inactiveTrackColor: context.lw.surfaceRaised,
      thumbColor: context.lw.brandMint,
      overlayColor: context.lw.brandMint.withValues(alpha: 0.2),
      activeTickMarkColor: Colors.transparent,
      inactiveTickMarkColor: Colors.transparent,
      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 21),
      trackShape: const RoundedRectSliderTrackShape(),
    ),
    child: Slider(
      value: value,
      min: min,
      max: max,
      divisions: divisions < 1 ? null : divisions,
      semanticFormatterCallback: (_) => label,
      onChanged: min < max ? changed : null,
    ),
  );

  Widget _valueBox(String title, String value) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
    decoration: BoxDecoration(
      border: Border.all(color: context.lw.textMuted),
      borderRadius: BorderRadius.circular(32),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          title,
          style: TextStyle(color: context.lw.textMuted, fontSize: 13),
        ),
        Text(
          value,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 19,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    ),
  );

  Widget _range(String low, String high) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 8),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(low, style: TextStyle(color: context.lw.textMuted)),
        Text(high, style: TextStyle(color: context.lw.textMuted)),
      ],
    ),
  );

  Widget _content() {
    final product = _product;
    if (product == null) {
      return ListView(
        padding: const EdgeInsets.all(22),
        children: [
          ErrorLine(_error),
          TextButton(onPressed: _load, child: const Text('Try again')),
        ],
      );
    }
    if (_max < _min) {
      return ListView(
        padding: const EdgeInsets.all(22),
        children: [
          SectionHeading(
            'Not available yet',
            body:
                'Your borrowing limit is below the smallest loan of ${shillings(_min.round())}.',
          ),
        ],
      );
    }
    final range = _max - _min;
    final total = _quote?['total_repayable'];
    return ListView(
      padding: const EdgeInsets.symmetric(horizontal: 22),
      children: [
        const Center(child: LendwiseLogo()),
        const SizedBox(height: 28),
        _figure(
          'Loan amount',
          shillings(_quote?['amount_received'] ?? _amount.round()),
          '(the amount you will receive)',
        ),
        Divider(height: 28, color: context.lw.surfaceRaised),
        _figure(
          'Total due amount',
          total == null ? '…' : shillings(total),
          '(the amount you need to repay)',
        ),
        const SizedBox(height: 26),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: Text(
                'I would like to borrow',
                style: TextStyle(color: context.lw.text, fontSize: 17),
              ),
            ),
            Flexible(
              child: _valueBox(
                'Amount',
                shillings(_amount.round()).substring(4),
              ),
            ),
          ],
        ),
        _slider(
          value: _amount,
          min: _min,
          max: _max,
          divisions: (range / _step).floor(),
          label: shillings(_amount.round()),
          changed: (value) {
            _amount = value;
            _changed();
          },
        ),
        _range(shillings(_min.round()), shillings(_max.round())),
        const SizedBox(height: 18),
        Row(
          children: [
            Text('For', style: TextStyle(color: context.lw.text, fontSize: 17)),
            const SizedBox(width: 18),
            _valueBox(_unit, '$_term'),
          ],
        ),
        _slider(
          value: _termIndex.toDouble(),
          min: 0,
          max: (_terms.length - 1).toDouble(),
          divisions: _terms.length - 1,
          label: '$_term $_unit',
          changed: (value) {
            _termIndex = value.round();
            _changed();
          },
        ),
        _range('${_terms.first}', '${_terms.last}'),
        ErrorLine(_error),
        const SizedBox(height: 24),
        PrimaryButton(
          label: 'GET OFFER',
          accent: true,
          onPressed: _quote == null ? null : _getOffer,
        ),
        const SizedBox(height: 24),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      iconTheme: IconThemeData(color: context.lw.text),
    ),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : SafeArea(child: _content()),
  );
}
