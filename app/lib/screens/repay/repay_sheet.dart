import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../data/mobile_money.dart';
import '../../design/lw_colors.dart';
import '../../design/lw_dark.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../flow/borrow_flow.dart';

enum PaymentResult { paid, failed }

/// What repayment needs from the backend.
abstract class RepayGateway {
  /// Starts a mobile money collection; completes when the borrower approves
  /// or declines the prompt on their phone, or it times out.
  Future<PaymentResult> collectMobileMoney({
    required int amount,
    required String msisdn,
  });

  /// Opens the card checkout and completes with its result.
  Future<PaymentResult> payByCard({required int amount});
}

class DevRepayGateway implements RepayGateway {
  @override
  Future<PaymentResult> collectMobileMoney({
    required int amount,
    required String msisdn,
  }) => Future.delayed(const Duration(seconds: 4), () => PaymentResult.paid);

  @override
  Future<PaymentResult> payByCard({required int amount}) =>
      Future.delayed(const Duration(seconds: 2), () => PaymentResult.paid);
}

enum _Step {
  choose,
  enter,
  method,
  other,
  review,
  approve,
  received,
  card,
  failed,
}

/// The "Repay" bottom sheet (Figma 10 · Repayments and its overlays).
/// Returns the amount paid, or null when closed without paying.
Future<int?> showRepaySheet(
  BuildContext context, {
  required int leftToRepay,
  required String ownNumber,
  required RepayGateway gateway,
  int? dueNow,
  DateTime? dueDate,
}) {
  final c = context.lw;
  final target = lwNavigatorKey.currentContext ?? context;
  return showModalBottomSheet<int>(
    context: target,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: BoxConstraints(
      maxWidth: 520,
      maxHeight: MediaQuery.sizeOf(target).height * 0.9,
    ),
    backgroundColor: Colors.transparent,
    barrierColor: c.shade,
    builder: (ctx) =>
        _RepaySheet(
          left: leftToRepay,
          ownNumber: ownNumber,
          gateway: gateway,
          dueNow: dueNow,
          dueDate: dueDate,
        ),
  );
}

class _RepaySheet extends StatefulWidget {
  const _RepaySheet({
    required this.left,
    required this.ownNumber,
    required this.gateway,
    this.dueNow,
    this.dueDate,
  });

  /// This week's payment and when it is due (ADR 0027), when the loan is repaid weekly.
  final int? dueNow;
  final DateTime? dueDate;

  final int left;
  final String ownNumber;
  final RepayGateway gateway;

  @override
  State<_RepaySheet> createState() => _RepaySheetState();
}

class _RepaySheetState extends State<_RepaySheet> {
  _Step _step = _Step.choose;
  final List<_Step> _history = [];
  int _amount = 0;
  String _digits = '';
  String _payFrom = '';
  final _other = TextEditingController();

  @override
  void initState() {
    super.initState();
    _payFrom = widget.ownNumber;
  }

  @override
  void dispose() {
    _other.dispose();
    super.dispose();
  }

  void _go(_Step s) => setState(() {
    _history.add(_step);
    _step = s;
  });

  void _back() {
    if (_history.isEmpty) return Navigator.of(context).pop();
    setState(() => _step = _history.removeLast());
  }

  Future<void> _collect() async {
    _go(_Step.approve);
    final r = await widget.gateway.collectMobileMoney(
      amount: _amount,
      msisdn: normaliseMsisdn(_payFrom) ?? _payFrom,
    );
    if (!mounted) return;
    HapticFeedback.mediumImpact();
    setState(
      () => _step = r == PaymentResult.paid ? _Step.received : _Step.failed,
    );
  }

  Future<void> _card() async {
    final r = await widget.gateway.payByCard(amount: _amount);
    if (!mounted) return;
    setState(
      () => _step = r == PaymentResult.paid ? _Step.received : _Step.failed,
    );
  }

  String _network(String msisdn) => switch (networkOf(msisdn)) {
    MobileNetwork.mtn => 'MTN',
    MobileNetwork.airtel => 'Airtel',
    null => 'Mobile money',
  };

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: Container(
        decoration: BoxDecoration(
          color: context.c(0xFFFDFD),
          borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
        ),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: AnimatedSize(
              duration: const Duration(milliseconds: 260),
              curve: Curves.easeOutCubic,
              alignment: Alignment.bottomCenter,
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 200),
                transitionBuilder: (child, a) =>
                    FadeTransition(opacity: a, child: child),
                child: KeyedSubtree(
                  key: ValueKey(_step),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(24, 12, 24, 20),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Center(
                          child: Container(
                            width: 40,
                            height: 4,
                            decoration: BoxDecoration(
                              color: context.c(0xE1D5E6),
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                        ..._content(c),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _content(LwColors c) {
    final ink = context.c(0x25192A);
    final soft = context.c(0x66596F);
    final purple = context.isDark
        ? const Color(0xFFE4B7FF)
        : const Color(0xFF65218B);
    Widget squareButton(String icon, VoidCallback onTap, String label) =>
        Semantics(
          button: true,
          label: label,
          child: LwPressable(
            onTap: onTap,
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: context.c(0xF4F0F5),
                borderRadius: BorderRadius.circular(14),
              ),
              alignment: Alignment.center,
              child: LwSvg(icon, width: 24, height: 24, color: purple),
            ),
          ),
        );
    Widget header(String title, {bool close = false}) => Padding(
      padding: const EdgeInsets.only(top: 17),
      child: Row(
        children: [
          if (!close) ...[
            squareButton('repay_back', _back, 'Back'),
            const SizedBox(width: 10),
          ],
          Expanded(
            child: Text(
              title,
              style: lwText(23, weight: FontWeight.w700, color: ink),
            ),
          ),
          const SizedBox(width: 8),
          if (close)
            squareButton(
              'repay_close',
              () => Navigator.of(context).pop(),
              'Close',
            )
          else
            const LwSvg('sheet_mark', width: 20, height: 20),
        ],
      ),
    );
    Widget sub(String t) => Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Text(t, style: lwText(14, color: soft)),
    );
    Widget option(
      String icon,
      String title,
      String detail,
      VoidCallback onTap, {
      Widget? leading,
    }) => Padding(
      padding: const EdgeInsets.only(top: 12),
      child: LwPressable(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 60),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: context.c(0xF4F0F5),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Row(
            children: [
              leading ??
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: context.c(0xF2E7F7),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    alignment: Alignment.center,
                    child: LwSvg(icon, width: 24, height: 24, color: purple),
                  ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: lwText(15, weight: FontWeight.w700, color: ink),
                    ),
                    const SizedBox(height: 4),
                    Text(detail, style: lwText(12, color: soft)),
                  ],
                ),
              ),
              LwSvg('repay_open', width: 20, height: 20, color: purple),
            ],
          ),
        ),
      ),
    );
    Widget yellow(String label, VoidCallback? onTap) => Padding(
      padding: const EdgeInsets.only(top: 24),
      child: LwPressable(
        onTap: onTap,
        child: AnimatedOpacity(
          duration: const Duration(milliseconds: 160),
          opacity: onTap == null ? 0.45 : 1,
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: LwColors.yellow,
              borderRadius: BorderRadius.circular(16),
            ),
            alignment: Alignment.center,
            child: Text(
              label,
              textAlign: TextAlign.center,
              style: lwText(
                16,
                weight: FontWeight.w700,
                color: const Color(0xFF291A2B),
              ),
            ),
          ),
        ),
      ),
    );
    Widget status(Color bg, String icon, String title, String body) => Column(
      children: [
        const SizedBox(height: 36),
        TweenAnimationBuilder<double>(
          tween: Tween(begin: 0.6, end: 1),
          duration: const Duration(milliseconds: 380),
          curve: Curves.easeOutBack,
          builder: (_, s, child) => Transform.scale(scale: s, child: child),
          child: Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(24),
            ),
            alignment: Alignment.center,
            child: LwSvg(icon, width: 48, height: 48),
          ),
        ),
        const SizedBox(height: 13),
        Text(
          title,
          textAlign: TextAlign.center,
          style: lwText(25, weight: FontWeight.w700, color: ink),
        ),
        const SizedBox(height: 10),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text(
            body,
            textAlign: TextAlign.center,
            style: lwText(14, color: soft),
          ),
        ),
      ],
    );

    final left = widget.left;
    final ownLabel = '${displayMsisdn(widget.ownNumber)} · Your number';
    switch (_step) {
      case _Step.choose:
        return [
          header('How much will you pay?', close: true),
          sub('UGX ${ugx(left)} left to repay'),
          const SizedBox(height: 2),
          if (widget.dueNow != null && widget.dueNow! > 0 && widget.dueNow! < left)
            option(
              'pay_week',
              'Pay this week\'s payment',
              'UGX ${ugx(widget.dueNow!)}'
                  '${widget.dueDate == null ? '' : ' · due ${shortDate(widget.dueDate!)}'}',
              () {
                _amount = widget.dueNow!;
                _go(_Step.method);
              },
            ),
          option('pay_full', 'Pay in full', 'UGX ${ugx(left)}', () {
            _amount = left;
            _go(_Step.method);
          }),
          option(
            'pay_part',
            'Pay part',
            'Enter a different amount',
            () => _go(_Step.enter),
          ),
          const SizedBox(height: 20),
        ];
      case _Step.enter:
        final v = int.tryParse(_digits) ?? 0;
        final ok = v >= 1000 && v <= left;
        return [
          header('Enter an amount'),
          sub('You can pay up to UGX ${ugx(left)}.'),
          const SizedBox(height: 22),
          Container(
            constraints: const BoxConstraints(minHeight: 66),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: context.c(0xF2E7F7),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 54),
                  child: Padding(
                    padding: const EdgeInsets.only(right: 10),
                    child: Text(
                      'UGX',
                      style: lwText(15, weight: FontWeight.w700, color: purple),
                    ),
                  ),
                ),
                Expanded(
                  child: TextField(
                    autofocus: true,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(9),
                    ],
                    onChanged: (s) => setState(() => _digits = s),
                    style: lwText(27, weight: FontWeight.w700, color: ink),
                    cursorColor: ink,
                    decoration: const InputDecoration(
                      isCollapsed: true,
                      border: InputBorder.none,
                      hintText: '0',
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 17),
            child: Text(
              v > left
                  ? 'That is more than you owe.'
                  : 'UGX ${ugx((left - v).clamp(0, left))} will remain after this payment.',
              style: lwText(13, color: v > left ? LwColors.coral : soft),
            ),
          ),
          yellow(
            'Continue',
            ok
                ? () {
                    _amount = v;
                    _go(_Step.method);
                  }
                : null,
          ),
        ];
      case _Step.method:
        return [
          header('Choose how to pay'),
          sub('UGX ${ugx(_amount)} to pay'),
          const SizedBox(height: 2),
          option(
            'repay_phone',
            '${_network(widget.ownNumber)} Mobile Money',
            ownLabel,
            () {
              _payFrom = widget.ownNumber;
              _go(_Step.review);
            },
            leading: NetworkLogo.assetFor(widget.ownNumber) == null
                ? null
                : NetworkLogo(widget.ownNumber, size: 44),
          ),
          option(
            'repay_phone',
            'Use another number',
            'MTN or Airtel mobile money',
            () => _go(_Step.other),
            leading: const _BothNetworks(),
          ),
          option(
            'repay_card',
            'Pay by card',
            'Visa or Mastercard · secure checkout',
            () => _go(_Step.card),
            leading: const LwSvg('pay_card_brand', width: 44, height: 44),
          ),
          const SizedBox(height: 20),
        ];
      case _Step.other:
        final n = normaliseMsisdn(_other.text);
        final net = networkOf(_other.text);
        return [
          header('Use another number'),
          sub('The owner approves the payment on their phone.'),
          const SizedBox(height: 26),
          Container(
            constraints: const BoxConstraints(minHeight: 63),
            padding: const EdgeInsets.fromLTRB(16, 9, 16, 9),
            decoration: BoxDecoration(
              color: context.c(0xF2E7F7),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Mobile money number', style: lwText(12, color: purple)),
                const SizedBox(height: 4),
                TextField(
                  controller: _other,
                  autofocus: true,
                  keyboardType: TextInputType.phone,
                  inputFormatters: [
                    FilteringTextInputFormatter.allow(RegExp(r'[0-9 +]')),
                    LengthLimitingTextInputFormatter(16),
                  ],
                  onChanged: (_) => setState(() {}),
                  style: lwText(19, weight: FontWeight.w700, color: ink),
                  cursorColor: ink,
                  decoration: const InputDecoration(
                    isCollapsed: true,
                    border: InputBorder.none,
                    hintText: '07XX XXX XXX',
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(
              net == null ? ' ' : net.label,
              style: lwText(13, color: soft),
            ),
          ),
          yellow(
            'Review payment',
            n == null
                ? null
                : () {
                    _payFrom = n;
                    _go(_Step.review);
                  },
          ),
        ];
      case _Step.review:
        final net = networkOf(_payFrom);
        final short = switch (net) {
          MobileNetwork.mtn => 'MTN MoMo',
          MobileNetwork.airtel => 'Airtel Money',
          null => 'Mobile money',
        };
        return [
          header('Review payment'),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
            decoration: BoxDecoration(
              color: context.c(0xF2E7F7),
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Amount to pay', style: lwText(13, color: soft)),
                const SizedBox(height: 4),
                Text(
                  'UGX ${ugx(_amount)}',
                  style: lwText(16, weight: FontWeight.w700, color: ink),
                ),
                const SizedBox(height: 14),
                Text('Pay from', style: lwText(13, color: soft)),
                const SizedBox(height: 4),
                PayoutLine(
                  _payFrom,
                  text: '$short · ${displayMsisdn(_payFrom)}',
                  style: lwText(16, weight: FontWeight.w700, color: ink),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 14, left: 1),
            child: Text(
              _amount >= left
                  ? 'This payment clears your loan.'
                  : 'UGX ${ugx(left - _amount)} will remain after this payment.',
              style: lwText(13, color: soft),
            ),
          ),
          yellow('Pay UGX ${ugx(_amount)}', _collect),
        ];
      case _Step.approve:
        return [
          status(
            context.c(0xF1E5F8),
            'repay_phone_colored',
            'Approve on your phone',
            'Open the mobile money prompt and approve UGX ${ugx(_amount)} with your PIN.',
          ),
          const SizedBox(height: 40),
          const _Waiting(),
          const SizedBox(height: 30),
        ];
      case _Step.received:
        return [
          status(
            const Color(0xFF8433B8),
            'repay_done_check',
            'Payment received',
            _amount >= left
                ? 'UGX ${ugx(_amount)} paid. Your loan is fully repaid.'
                : 'UGX ${ugx(_amount)} paid. UGX ${ugx(left - _amount)} left to repay.',
          ),
          yellow('Done', () => Navigator.of(context).pop(_amount)),
        ];
      case _Step.card:
        return [
          header('Pay by card'),
          sub('Continue to Flutterwave to enter your card details securely.'),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
            decoration: BoxDecoration(
              color: context.c(0xF2E7F7),
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Amount to pay', style: lwText(13, color: soft)),
                const SizedBox(height: 4),
                Text(
                  'UGX ${ugx(_amount)}',
                  style: lwText(16, weight: FontWeight.w700, color: ink),
                ),
              ],
            ),
          ),
          yellow('Continue to Flutterwave', _card),
        ];
      case _Step.failed:
        return [
          status(
            const Color(0xFFC83C54),
            'repay_warn',
            'Payment not completed',
            'No money was taken. Try again or choose another way to pay.',
          ),
          yellow(
            'Choose payment method',
            () => setState(() {
              _history.clear();
              _history.add(_Step.choose);
              _step = _Step.method;
            }),
          ),
        ];
    }
  }
}

class _Waiting extends StatefulWidget {
  const _Waiting();

  @override
  State<_Waiting> createState() => _WaitingState();
}

class _WaitingState extends State<_Waiting>
    with SingleTickerProviderStateMixin {
  late final _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
    opacity: Tween(begin: 0.45, end: 1.0).animate(_c),
    child: Text(
      'Waiting for approval…',
      textAlign: TextAlign.center,
      style: lwText(
        14,
        weight: FontWeight.w700,
        color: context.isDark
            ? const Color(0xFFE4B7FF)
            : const Color(0xFF65218B),
      ),
    ),
  );
}


/// MTN and Airtel badges overlapping, for "any mobile money number".
class _BothNetworks extends StatelessWidget {
  const _BothNetworks();

  @override
  Widget build(BuildContext context) => SizedBox(
        width: 44,
        height: 44,
        child: Stack(
          children: [
            const Positioned(left: 0, top: 0, child: NetworkLogo('MTN', size: 30)),
            Positioned(
              right: 0,
              bottom: 0,
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(9),
                  border: Border.all(color: context.lw.surface, width: 2),
                ),
                child: const NetworkLogo('Airtel', size: 30),
              ),
            ),
          ],
        ),
      );
}
