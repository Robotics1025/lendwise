import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import 'loan_offer_screen.dart';

/// One large amount field, bounded by the product and the borrower's limit.
class LoanAmountScreen extends StatefulWidget {
  final AppState appState;
  const LoanAmountScreen({super.key, required this.appState});
  @override
  State<LoanAmountScreen> createState() => _LoanAmountScreenState();
}

class _LoanAmountScreenState extends State<LoanAmountScreen> {
  final _amount = TextEditingController();
  Map<String, dynamic>? _product;
  double _min = 0;
  double _max = 0;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _amount.dispose();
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
        _amount.text = max >= min ? max.round().toString() : '';
        _loading = false;
      });
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  void _fail(String message) {
    if (mounted) {
      setState(() {
        _loading = false;
        _busy = false;
        _error = message;
      });
    }
  }

  double? get _value => double.tryParse(_amount.text);

  bool get _valid {
    final value = _value;
    return value != null && value >= _min && value <= _max;
  }

  Future<void> _next() async {
    final product = _product!;
    setState(() {
      _busy = true;
      _error = null;
    });
    final terms = <String, dynamic>{
      'product_id': product['product_id'],
      'product_version': product['version'],
      'amount': _value!.round().toString(),
      'term': (product['allowed_terms'] as List).last,
      'term_unit': product['term_unit'],
    };
    try {
      final quote = await widget.appState.api.request(
        'POST',
        '/v1/loan-quotes',
        body: terms,
      );
      if (!mounted) return;
      setState(() => _busy = false);
      context.push(
        '/loan/offer',
        extra: LoanOfferRequest(
          product,
          terms,
          (quote as Map).cast<String, dynamic>(),
        ),
      );
    } on ApiException catch (error) {
      _fail(error.message);
    } catch (_) {
      _fail('Check your connection and try again.');
    }
  }

  Widget _body() {
    if (_product == null) {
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
    return Appear(
      child: ListView(
        padding: const EdgeInsets.all(22),
        children: [
          Text(
            'Enter credit amount',
            style: TextStyle(
              color: context.lw.text,
              fontSize: 26,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'From ${shillings(_min.round())} - to ${shillings(_max.round())}',
            style: TextStyle(color: context.lw.textMuted, fontSize: 16),
          ),
          const SizedBox(height: 40),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                'UGX',
                style: TextStyle(color: context.lw.text, fontSize: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: _amount,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (_) => setState(() => _error = null),
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 52,
                    fontWeight: FontWeight.w600,
                  ),
                  decoration: const InputDecoration(
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    filled: false,
                    isCollapsed: true,
                  ),
                ),
              ),
            ],
          ),
          Divider(height: 28, color: context.lw.textMuted),
          ErrorLine(_error),
          const SizedBox(height: 24),
          PrimaryButton(
            label: 'Next',
            busy: _busy,
            onPressed: _valid ? _next : null,
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      automaticallyImplyLeading: false,
      actions: [
        IconButton(
          tooltip: 'Close',
          icon: Icon(LucideIcons400.x, color: context.lw.text),
          onPressed: () => context.go('/dashboard/home'),
        ),
      ],
    ),
    body: _loading ? const LoadingView() : SafeArea(child: _body()),
  );
}
