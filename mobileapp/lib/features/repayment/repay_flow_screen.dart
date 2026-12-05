import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../data/mobile_money.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';

enum _Step { amount, method, confirm }

enum _Choice { full, due, part }

/// The smallest part payment; the full balance can always be paid, however small.
const minimumPartPayment = 500;

int _whole(Object? value) =>
    double.tryParse('$value'.replaceAll(',', ''))?.round() ?? 0;

/// Repaying a loan: how much, how to pay, then confirm.
class RepayFlowScreen extends StatefulWidget {
  final AppState appState;
  final String loanId;
  const RepayFlowScreen({
    super.key,
    required this.appState,
    required this.loanId,
  });

  @override
  State<RepayFlowScreen> createState() => _RepayFlowScreenState();
}

class _RepayFlowScreenState extends State<RepayFlowScreen> {
  final _part = TextEditingController();
  final _number = TextEditingController();
  _Step _step = _Step.amount;
  _Choice _choice = _Choice.full;
  List<Map<String, dynamic>> _methods = [];
  String? _methodId; // a saved method id, or 'other' for a typed number
  bool _busy = false;
  String? _error;

  Map<String, dynamic> get _loan => widget.appState.loans.firstWhere(
    (loan) => loan['id'] == widget.loanId,
    orElse: () => const {},
  );

  int get _balance => _whole(_loan['balance']);
  int get _due => _whole(_loan['next_due_amount']);

  int get _amount => switch (_choice) {
    _Choice.full => _balance,
    _Choice.due => _due,
    _Choice.part => int.tryParse(_part.text.replaceAll(',', '')) ?? 0,
  };

  /// What is sent: the server's own balance string for "pay in full", so nothing is rounded.
  String get _amountToSend =>
      _choice == _Choice.full ? '${_loan['balance']}' : '$_amount';

  /// Shown under the part amount while it cannot be paid.
  String? get _partProblem {
    if (_choice != _Choice.part || _part.text.isEmpty) return null;
    final amount = _amount;
    if (amount > _balance) {
      return 'Enter an amount up to ${shillings(_balance)}.';
    }
    if (amount < minimumPartPayment && amount != _balance) {
      return 'The smallest payment is ${shillings(minimumPartPayment)}, or pay the full balance.';
    }
    return null;
  }

  /// The number money is collected from: a saved method or the typed one.
  String? get _payFrom {
    if (_methodId == 'other') return normaliseMsisdn(_number.text);
    final method = _methods.where((m) => m['id'] == _methodId).firstOrNull;
    return method?['msisdn'] as String?;
  }

  @override
  void initState() {
    super.initState();
    _loadMethods();
  }

  @override
  void dispose() {
    _part.dispose();
    _number.dispose();
    super.dispose();
  }

  Future<void> _loadMethods() async {
    try {
      final data = await widget.appState.api.request(
        'GET',
        '/v1/me/payment-methods',
      );
      if (!mounted) return;
      setState(() {
        _methods = (data as List).cast<Map<String, dynamic>>();
        _methodId ??= _methods.isEmpty ? null : '${_methods.first['id']}';
      });
    } catch (_) {
      // Older servers have no payment methods: fall back to the loan's own number.
      if (!mounted) return;
      final payTo = '${_loan['pay_to'] ?? ''}';
      setState(() {
        _methods = [
          if (payTo.isNotEmpty)
            {
              'id': 'primary',
              'msisdn': payTo,
              'network': networkOf(payTo)?.name.toUpperCase(),
              'primary': true,
            },
        ];
        _methodId ??= _methods.isEmpty ? 'other' : 'primary';
      });
    }
  }

  void _next() {
    setState(() => _error = null);
    switch (_step) {
      case _Step.amount:
        final amount = _amount;
        if (amount <= 0 || amount > _balance) {
          setState(
            () => _error = 'Enter an amount up to ${shillings(_balance)}.',
          );
          return;
        }
        if (_partProblem != null) {
          setState(() => _error = _partProblem);
          return;
        }
        setState(() => _step = _Step.method);
      case _Step.method:
        if (_methodId == 'card') {
          setState(() => _step = _Step.confirm);
          return;
        }
        if (_payFrom == null) {
          setState(
            () => _error = 'Enter an MTN or Airtel number, like 0772 123 456.',
          );
          return;
        }
        if (networkOf(_payFrom!) == null) {
          setState(
            () => _error = 'Only MTN and Airtel mobile money numbers work.',
          );
          return;
        }
        setState(() => _step = _Step.confirm);
      case _Step.confirm:
        _pay();
    }
  }

  void _back() {
    setState(() => _error = null);
    switch (_step) {
      case _Step.amount:
        context.pop();
      case _Step.method:
        setState(() => _step = _Step.amount);
      case _Step.confirm:
        setState(() => _step = _Step.method);
    }
  }

  Future<void> _pay() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final card = _methodId == 'card';
      final after = await widget.appState.repay(
        widget.loanId,
        _amountToSend,
        method: card ? 'card' : null,
        // The loan's own number is the default, so only another number is sent.
        payFrom: card || _payFrom == '${_loan['pay_to']}' ? null : _payFrom,
      );
      if (!mounted) return;
      final payment = newestRepayment(after);
      final id = '${payment?['id'] ?? ''}';
      final checkout = payment?['checkout_url'] as String?;
      if (card && checkout != null) {
        // The card is typed on Flutterwave's page, never in LendWise.
        await launchUrl(Uri.parse(checkout), mode: LaunchMode.inAppBrowserView);
        if (!mounted) return;
      }
      context.pushReplacement(
        id.isEmpty
            ? '/loans/${widget.loanId}/repay/waiting'
            : '/loans/${widget.loanId}/repay/waiting?payment=${Uri.encodeQueryComponent(id)}',
      );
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

  Widget _title(String text, [String? body]) => Padding(
    padding: const EdgeInsets.only(bottom: 22),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          text,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 26,
            fontWeight: FontWeight.w700,
          ),
        ),
        if (body != null) ...[
          const SizedBox(height: 6),
          Text(
            body,
            style: TextStyle(color: context.lw.textMuted, fontSize: 15),
          ),
        ],
      ],
    ),
  );

  Widget _option({
    required bool selected,
    required VoidCallback? onTap,
    required Widget leading,
    required String title,
    String? subtitle,
    Widget? trailing,
    Key? key,
  }) => Padding(
    key: key,
    padding: const EdgeInsets.only(bottom: 12),
    child: Material(
      color: context.lw.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: selected ? context.lw.brandMint : context.lw.surfaceRaised,
          width: 2,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              leading,
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        color: onTap == null
                            ? context.lw.textMuted
                            : context.lw.text,
                        fontSize: 17,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: TextStyle(
                          color: context.lw.textMuted,
                          fontSize: 14,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              trailing ??
                  Icon(
                    selected
                        ? LucideIcons400.circleCheck
                        : LucideIcons400.circle,
                    color: selected
                        ? context.lw.brandGreenText
                        : context.lw.textMuted,
                  ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _amountIcon(IconData icon) => Container(
    width: 44,
    height: 44,
    decoration: BoxDecoration(
      color: context.lw.brandMint.withValues(alpha: 0.16),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Icon(icon, color: context.lw.brandGreenText),
  );

  Widget _amountHero() {
    final amount = _amount;
    final left = (_balance - amount).clamp(0, _balance);
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0B2239), Color(0xFF123B52)],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'You pay',
            style: TextStyle(color: Color(0xFFB9C6D3), fontSize: 15),
          ),
          const SizedBox(height: 4),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 180),
            child: Text(
              shillings(amount),
              key: ValueKey(amount),
              style: const TextStyle(
                color: Colors.white,
                fontSize: 34,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(height: 14),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: _balance == 0 ? 0 : (amount / _balance).clamp(0, 1),
              minHeight: 8,
              backgroundColor: Colors.white.withValues(alpha: 0.16),
              color: const Color(0xFF22D172),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            amount >= _balance
                ? 'Clears your loan'
                : '${shillings(left)} left after this',
            style: const TextStyle(color: Color(0xFFB9C6D3), fontSize: 14),
          ),
        ],
      ),
    );
  }

  void _setPart(int value) {
    setState(() {
      _choice = _Choice.part;
      _part.text = _grouped(value);
      _error = null;
    });
  }

  List<Widget> _amountStep() => [
    _title('How much do you want to pay?'),
    _amountHero(),
    const SizedBox(height: 22),
    _option(
      key: const ValueKey('pay-full'),
      selected: _choice == _Choice.full,
      onTap: () => setState(() => _choice = _Choice.full),
      leading: _amountIcon(LucideIcons400.circleCheckBig),
      title: 'Pay in full',
      subtitle: shillings(_balance),
    ),
    if (_due > 0 && _due < _balance)
      _option(
        key: const ValueKey('pay-due'),
        selected: _choice == _Choice.due,
        onTap: () => setState(() => _choice = _Choice.due),
        leading: _amountIcon(LucideIcons400.calendarCheck),
        title: 'Amount due',
        subtitle: '${shillings(_due)} · ${shortDate(_loan['next_due_date'])}',
      ),
    _option(
      key: const ValueKey('pay-part'),
      selected: _choice == _Choice.part,
      onTap: () => setState(() => _choice = _Choice.part),
      leading: _amountIcon(LucideIcons400.pieChart),
      title: 'Pay part',
      subtitle: 'Any amount you choose',
    ),
    AnimatedSize(
      duration: const Duration(milliseconds: 200),
      child: _choice == _Choice.part
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 4),
                TextField(
                  key: const ValueKey('part-amount'),
                  controller: _part,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(12),
                    const _ThousandsFormatter(),
                  ],
                  onChanged: (_) => setState(() => _error = null),
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 28,
                    fontWeight: FontWeight.w700,
                  ),
                  decoration: InputDecoration(
                    prefixText: 'UGX  ',
                    hintText: '0',
                    errorText: _partProblem,
                    errorMaxLines: 2,
                    filled: true,
                    fillColor: context.lw.surfaceRaised,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(18),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final share in const [25, 50, 75])
                      ChoiceChip(
                        label: Text('$share%'),
                        selected: _amount == (_balance * share / 100).round(),
                        onSelected: (_) =>
                            _setPart((_balance * share / 100).round()),
                      ),
                  ],
                ),
              ],
            )
          : const SizedBox(width: double.infinity),
    ),
  ];

  List<Widget> _methodStep() {
    final typed = networkOf(_number.text);
    return [
      _title('How do you want to pay?', 'Paying ${shillings(_amount)}'),
      Text(
        'MOBILE MONEY',
        style: TextStyle(
          color: context.lw.textMuted,
          fontWeight: FontWeight.w700,
          fontSize: 13,
        ),
      ),
      const SizedBox(height: 10),
      for (final method in _methods)
        _option(
          key: ValueKey('method-${method['id']}'),
          selected: _methodId == '${method['id']}',
          onTap: () => setState(() => _methodId = '${method['id']}'),
          leading: NetworkBadge(
            networkNamed(method['network']) ?? networkOf('${method['msisdn']}'),
          ),
          title: displayMsisdn('${method['msisdn']}'),
          subtitle: [
            (networkNamed(method['network']) ??
                        networkOf('${method['msisdn']}'))
                    ?.label ??
                'Mobile money',
            if (method['primary'] == true) 'your number',
            if (method['label'] != null) '${method['label']}',
          ].join(' · '),
        ),
      _option(
        key: const ValueKey('method-other'),
        selected: _methodId == 'other',
        onTap: () => setState(() => _methodId = 'other'),
        leading: NetworkBadge(_methodId == 'other' ? typed : null),
        title: 'Another number',
        subtitle: 'Pay from any MTN or Airtel number',
      ),
      AnimatedSize(
        duration: const Duration(milliseconds: 200),
        child: _methodId == 'other'
            ? Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: TextField(
                  key: const ValueKey('other-number'),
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
                    hintText: '0772 123 456',
                    helperText: typed?.label,
                    suffixIcon: Padding(
                      padding: const EdgeInsets.all(8),
                      child: NetworkBadge(typed, size: 34),
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                ),
              )
            : const SizedBox(width: double.infinity),
      ),
      const SizedBox(height: 10),
      Text(
        'CARD',
        style: TextStyle(
          color: context.lw.textMuted,
          fontWeight: FontWeight.w700,
          fontSize: 13,
        ),
      ),
      const SizedBox(height: 10),
      _option(
        key: const ValueKey('method-card'),
        selected: _methodId == 'card',
        onTap: () => setState(() => _methodId = 'card'),
        leading: const _CardBadge(),
        title: 'Debit or credit card',
        subtitle: 'Visa or Mastercard, on Flutterwave\'s secure page',
      ),
    ];
  }

  List<Widget> _confirmStep() {
    if (_methodId == 'card') return _confirmCard();
    final from = _payFrom ?? '';
    final network = networkOf(from);
    return [
      _title('Confirm payment'),
      LwCard(
        padding: const EdgeInsets.all(22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'You pay',
              style: TextStyle(color: context.lw.textMuted, fontSize: 15),
            ),
            const SizedBox(height: 4),
            Text(
              shillings(_amount),
              style: TextStyle(
                color: context.lw.text,
                fontSize: 34,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 18),
            Row(
              children: [
                NetworkBadge(network),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        network?.label ?? 'Mobile money',
                        style: TextStyle(color: context.lw.textMuted),
                      ),
                      Text(
                        displayMsisdn(from),
                        style: TextStyle(
                          color: context.lw.text,
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            Text(
              _amount >= _balance
                  ? 'This clears your loan.'
                  : 'Balance after this payment: ${shillings(_balance - _amount)}',
              style: TextStyle(color: context.lw.brandGreenText),
            ),
          ],
        ),
      ),
      const SizedBox(height: 16),
      Text(
        'After you tap Pay, approve the request on ${displayMsisdn(from)} '
        'with your mobile money PIN. Never share your PIN with anyone.',
        style: TextStyle(color: context.lw.textMuted, height: 1.4),
      ),
    ];
  }

  List<Widget> _confirmCard() => [
    _title('Confirm payment'),
    LwCard(
      padding: const EdgeInsets.all(22),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'You pay',
            style: TextStyle(color: context.lw.textMuted, fontSize: 15),
          ),
          const SizedBox(height: 4),
          Text(
            shillings(_amount),
            style: TextStyle(
              color: context.lw.text,
              fontSize: 34,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 18),
          Row(
            children: [
              const _CardBadge(),
              const SizedBox(width: 14),
              Expanded(
                child: Text(
                  'Debit or credit card',
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ),
    const SizedBox(height: 16),
    Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          LucideIcons400.lockKeyhole,
          size: 18,
          color: context.lw.brandGreenText,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            'Flutterwave\'s secure page opens. Enter your card there; LendWise never sees your card number.',
            style: TextStyle(color: context.lw.textMuted, height: 1.4),
          ),
        ),
      ],
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final children = switch (_step) {
      _Step.amount => _amountStep(),
      _Step.method => _methodStep(),
      _Step.confirm => _confirmStep(),
    };
    return PopScope(
      canPop: _step == _Step.amount,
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
              onPressed: () => context.pop(),
            ),
          ],
        ),
        body: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: Appear(
                  key: ValueKey(_step),
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(22, 4, 22, 12),
                    children: children,
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(22, 0, 22, 16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ErrorLine(_error),
                    PrimaryButton(
                      label: _step == _Step.confirm
                          ? (_methodId == 'card'
                                ? 'Continue to card'
                                : 'Pay ${shillings(_amount)}')
                          : 'Next',
                      busy: _busy,
                      onPressed: _next,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A small card drawn with the Mastercard circles, for the card option.
class _CardBadge extends StatelessWidget {
  const _CardBadge();

  @override
  Widget build(BuildContext context) => Container(
    width: 44,
    height: 44,
    decoration: BoxDecoration(
      gradient: const LinearGradient(
        colors: [Color(0xFF1A2E44), Color(0xFF34506E)],
      ),
      borderRadius: BorderRadius.circular(11),
    ),
    alignment: Alignment.center,
    child: SizedBox(
      width: 26,
      height: 16,
      child: Stack(
        children: [
          Positioned(
            left: 0,
            child: Container(
              width: 16,
              height: 16,
              decoration: const BoxDecoration(
                color: Color(0xFFEB001B),
                shape: BoxShape.circle,
              ),
            ),
          ),
          Positioned(
            right: 0,
            child: Container(
              width: 16,
              height: 16,
              decoration: BoxDecoration(
                color: const Color(0xFFF79E1B).withValues(alpha: 0.9),
                shape: BoxShape.circle,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

String _grouped(int value) => value.toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => ',',
);

/// Shows 5000 as 5,000 while typing.
class _ThousandsFormatter extends TextInputFormatter {
  const _ThousandsFormatter();

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final digits = newValue.text.replaceAll(',', '');
    if (digits.isEmpty) return newValue.copyWith(text: '');
    final text = _grouped(int.parse(digits));
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}
