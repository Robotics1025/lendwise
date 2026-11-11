import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/mobile_money.dart';
import '../../providers/app_state.dart';

/// The borrower's mobile money numbers: the verified one loans are paid to, and others to
/// repay from.
class PaymentMethodsScreen extends StatefulWidget {
  final AppState appState;
  const PaymentMethodsScreen({super.key, required this.appState});

  @override
  State<PaymentMethodsScreen> createState() => _PaymentMethodsScreenState();
}

class _PaymentMethodsScreenState extends State<PaymentMethodsScreen> {
  List<Map<String, dynamic>>? _methods;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await widget.appState.api.request(
        'GET',
        '/v1/me/payment-methods',
      );
      if (mounted) {
        setState(() {
          _methods = (data as List).cast<Map<String, dynamic>>();
          _error = null;
        });
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    }
  }

  Future<void> _add() async {
    final added = await showBlurSheet<bool>(
      context,
      builder: (_) => _AddNumberSheet(appState: widget.appState),
    );
    if (added == true) await _load();
  }

  Future<void> _remove(Map<String, dynamic> method) async {
    final sure = await confirmSheet(
      context,
      title: 'Remove ${displayMsisdn('${method['msisdn']}')}?',
      body: 'You can add it again at any time.',
      confirm: 'Remove',
      cancel: 'Keep it',
      destructive: true,
    );
    if (!sure) return;
    try {
      await widget.appState.api.request(
        'DELETE',
        '/v1/me/payment-methods/${method['id']}',
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    }
  }

  Widget _method(Map<String, dynamic> method) {
    final msisdn = '${method['msisdn']}';
    final network = networkNamed(method['network']) ?? networkOf(msisdn);
    final primary = method['primary'] == true;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: LwCard(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            NetworkBadge(network),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    displayMsisdn(msisdn),
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    [
                      network?.label ?? 'Mobile money',
                      if (method['label'] != null) '${method['label']}',
                    ].join(' · '),
                    style: TextStyle(color: context.lw.textMuted, fontSize: 14),
                  ),
                  if (primary) ...[
                    const SizedBox(height: 6),
                    const StatusChip(
                      'Loans are paid here',
                      tone: Tone.positive,
                    ),
                  ],
                ],
              ),
            ),
            if (!primary)
              IconButton(
                tooltip: 'Remove',
                icon: Icon(LucideIcons400.trash2, color: context.lw.danger),
                onPressed: () => _remove(method),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final methods = _methods;
    return DetailPage(
      title: 'Payment methods',
      subtitle:
          'Numbers you can repay from. Loans are paid to your verified number.',
      onRefresh: _load,
      bottom: PrimaryButton(label: 'Add mobile money number', onPressed: _add),
      children: [
        if (_error != null) ErrorLine(_error),
        if (methods == null && _error == null) const LoadingView(),
        if (methods != null) ...[
          for (final method in methods) _method(method),
          const SizedBox(height: 8),
          LwCard(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: context.lw.surfaceRaised,
                    borderRadius: BorderRadius.circular(11),
                  ),
                  child: Icon(
                    LucideIcons400.creditCard,
                    color: context.lw.textMuted,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    'Cards are coming soon, through a secure checkout so your card number never passes through LendWise.',
                    style: TextStyle(color: context.lw.textMuted, fontSize: 14),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _AddNumberSheet extends StatefulWidget {
  final AppState appState;
  const _AddNumberSheet({required this.appState});

  @override
  State<_AddNumberSheet> createState() => _AddNumberSheetState();
}

class _AddNumberSheetState extends State<_AddNumberSheet> {
  final _number = TextEditingController();
  final _label = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _number.dispose();
    _label.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final msisdn = normaliseMsisdn(_number.text);
    if (msisdn == null || networkOf(msisdn) == null) {
      setState(
        () => _error = 'Enter an MTN or Airtel number, like 0772 123 456.',
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.appState.api.request(
        'POST',
        '/v1/me/payment-methods',
        body: {
          'kind': 'mobile_money',
          'msisdn': msisdn,
          if (_label.text.trim().isNotEmpty) 'label': _label.text.trim(),
        },
      );
      if (mounted) Navigator.of(context).pop(true);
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

  @override
  Widget build(BuildContext context) {
    final network = networkOf(_number.text);
    return Padding(
      padding: EdgeInsets.fromLTRB(
        22,
        22,
        22,
        18 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Add mobile money number',
            style: TextStyle(
              color: context.lw.text,
              fontSize: 21,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            key: const ValueKey('new-number'),
            controller: _number,
            autofocus: true,
            keyboardType: TextInputType.phone,
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9+ ]')),
              LengthLimitingTextInputFormatter(16),
            ],
            onChanged: (_) => setState(() => _error = null),
            style: TextStyle(color: context.lw.text, fontSize: 20),
            decoration: InputDecoration(
              labelText: 'Phone number',
              hintText: '0772 123 456',
              helperText: network?.label ?? 'MTN or Airtel',
              suffixIcon: Padding(
                padding: const EdgeInsets.all(8),
                child: NetworkBadge(network, size: 34),
              ),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(16),
              ),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _label,
            maxLength: 40,
            style: TextStyle(color: context.lw.text),
            decoration: InputDecoration(
              labelText: 'Name it (optional)',
              hintText: 'Shop phone',
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(16),
              ),
            ),
          ),
          ErrorLine(_error),
          const SizedBox(height: 8),
          PrimaryButton(label: 'Save number', busy: _busy, onPressed: _save),
        ],
      ),
    );
  }
}
