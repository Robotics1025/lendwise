import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';

/// A loan's payments, newest first.
List<Map<String, dynamic>> paymentsOf(Map<String, dynamic>? loan) {
  final payments = (loan?['payments'] as List? ?? const [])
      .cast<Map<String, dynamic>>()
      .toList();
  payments.sort((a, b) => '${b['created_at']}'.compareTo('${a['created_at']}'));
  return payments;
}

Map<String, dynamic>? paymentIn(Map<String, dynamic>? loan, String id) {
  for (final payment in paymentsOf(loan)) {
    if (payment['id'] == id) return payment;
  }
  return null;
}

/// "10 Nov 2026, 12:30" in local time.
String dateTime(Object? iso) {
  final value = DateTime.tryParse('$iso')?.toLocal();
  if (value == null) return '';
  final time =
      '${value.hour.toString().padLeft(2, '0')}:${value.minute.toString().padLeft(2, '0')}';
  return '${shortDate(value.toIso8601String())}, $time';
}

enum _Wait { waiting, failed, timedOut }

/// "Approve the payment on your phone": polls the loan until the payment settles.
class RepayWaitingScreen extends StatefulWidget {
  final AppState appState;
  final String loanId;
  final String? paymentId;
  final Duration interval;
  final Duration limit;
  const RepayWaitingScreen({
    super.key,
    required this.appState,
    required this.loanId,
    this.paymentId,
    this.interval = const Duration(seconds: 3),
    this.limit = const Duration(minutes: 2),
  });

  @override
  State<RepayWaitingScreen> createState() => _RepayWaitingScreenState();
}

class _RepayWaitingScreenState extends State<RepayWaitingScreen> {
  Timer? _timer;
  var _state = _Wait.waiting;
  var _elapsed = Duration.zero;
  bool _checking = false;
  Map<String, dynamic>? _loan;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    _timer?.cancel();
    _elapsed = Duration.zero;
    setState(() => _state = _Wait.waiting);
    _check();
    _timer = Timer.periodic(widget.interval, (_) {
      _elapsed += widget.interval;
      if (_elapsed >= widget.limit) {
        _timer?.cancel();
        if (mounted && _state == _Wait.waiting) {
          setState(() => _state = _Wait.timedOut);
        }
        return;
      }
      _check();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    if (_checking) return;
    _checking = true;
    try {
      final loan = await widget.appState.loadLoan(widget.loanId);
      if (!mounted) return;
      _loan = loan;
      final payment = widget.paymentId == null
          ? paymentsOf(loan).where((p) => p['kind'] == 'repayment').firstOrNull
          : paymentIn(loan, widget.paymentId!);
      switch (payment?['status']) {
        case 'succeeded':
          _timer?.cancel();
          context.pushReplacement(
            '/loans/${widget.loanId}/receipt/${payment!['id']}',
          );
        case 'failed':
          _timer?.cancel();
          setState(() => _state = _Wait.failed);
      }
    } catch (_) {
      // A dropped connection is not a failed payment; keep waiting.
    } finally {
      _checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final loan = _loan ?? _find();
    return switch (_state) {
      _Wait.waiting => WaitingPage(
        key: const ValueKey('repay-waiting'),
        title: 'Approve the payment on your phone',
        body:
            'We sent a Mobile Money request to ${loan?['pay_to'] ?? 'your number'}. Enter your PIN on the prompt to finish. This page updates by itself.',
        action: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LinearProgressIndicator(
              color: context.lw.brandMint,
              backgroundColor: context.lw.surfaceRaised,
            ),
            const SizedBox(height: 18),
            Text(
              'No prompt? Dial your Mobile Money menu and check pending approvals.',
              style: TextStyle(color: context.lw.textMuted, fontSize: 15),
            ),
          ],
        ),
      ),
      _Wait.failed => WaitingPage(
        key: const ValueKey('repay-failed'),
        title: 'The payment did not go through',
        body: 'No money left your account. This happens when the prompt is declined, times out or the balance is too low.',
        action: Column(
          children: [
            PrimaryButton(
              label: 'Try again',
              onPressed: loan == null
                  ? null
                  : () => showRepaySheet(
                      context,
                      widget.appState,
                      loan,
                      replace: true,
                    ),
            ),
            const SizedBox(height: 8),
            TextButton(
              onPressed: () => context.go('/loans/${widget.loanId}'),
              child: Text(
                'Back to my loan',
                style: TextStyle(color: context.lw.text, fontSize: 16),
              ),
            ),
          ],
        ),
      ),
      _Wait.timedOut => WaitingPage(
        key: const ValueKey('repay-timeout'),
        title: 'Still waiting for your approval',
        body: 'If you approved the payment it will show on your loan shortly. You do not need to pay again.',
        action: Column(
          children: [
            PrimaryButton(label: 'Check again', onPressed: _start),
            const SizedBox(height: 8),
            TextButton(
              onPressed: () => context.go('/loans/${widget.loanId}'),
              child: Text(
                'Back to my loan',
                style: TextStyle(color: context.lw.text, fontSize: 16),
              ),
            ),
          ],
        ),
      ),
    };
  }

  Map<String, dynamic>? _find() {
    for (final loan in widget.appState.loans) {
      if (loan['id'] == widget.loanId) return loan;
    }
    return null;
  }
}

/// A clear record of one payment, easy to screenshot or share.
class ReceiptScreen extends StatefulWidget {
  final AppState appState;
  final String loanId;
  final String paymentId;
  const ReceiptScreen({
    super.key,
    required this.appState,
    required this.loanId,
    required this.paymentId,
  });

  @override
  State<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends State<ReceiptScreen> {
  String? _error;

  @override
  void initState() {
    super.initState();
    if (_loan == null || paymentIn(_loan, widget.paymentId) == null) {
      widget.appState.loadLoan(widget.loanId).catchError((Object error) {
        if (mounted) setState(() => _error = '$error');
        return <String, dynamic>{};
      });
    }
  }

  Map<String, dynamic>? get _loan {
    for (final loan in widget.appState.loans) {
      if (loan['id'] == widget.loanId) return loan;
    }
    return null;
  }

  String _text(Map<String, dynamic> loan, Map<String, dynamic> payment) => [
    'LendWise payment receipt',
    'Amount: ${shillings(payment['amount'])}',
    'Date: ${dateTime(payment['updated_at'] ?? payment['created_at'])}',
    'Reference: ${payment['id']}',
    'Loan balance left: ${shillings(loan['balance'])}',
  ].join('\n');

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final loan = _loan;
      final payment = paymentIn(loan, widget.paymentId);
      if (loan == null || payment == null) {
        return DetailPage(
          title: 'Receipt',
          children: [
            if (_error != null) ErrorLine(_error) else const LoadingView(),
          ],
        );
      }
      final received = payment['status'] == 'succeeded';
      final payout = payment['kind'] == 'payout';
      return DetailPage(
        title: 'Receipt',
        closeButton: true,
        bottom: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            PrimaryButton(
              label: 'Done',
              onPressed: () => context.go('/dashboard/home'),
            ),
            TextButton.icon(
              onPressed: () => SharePlus.instance.share(
                ShareParams(text: _text(loan, payment)),
              ),
              icon: Icon(LucideIcons400.share2, color: context.lw.text),
              label: Text(
                'Share receipt',
                style: TextStyle(color: context.lw.text, fontSize: 16),
              ),
            ),
          ],
        ),
        children: [
          LwCard(
            key: const ValueKey('receipt-card'),
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                CircleAvatar(
                  radius: 34,
                  backgroundColor: context.toneWash(
                    received ? Tone.positive : Tone.warning,
                  ),
                  child: Icon(
                    received ? LucideIcons400.check : LucideIcons400.hourglass,
                    size: 34,
                    color: context.toneColor(
                      received ? Tone.positive : Tone.warning,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  received
                      ? (payout ? 'Money sent to you' : 'Payment received')
                      : 'Payment ${payment['status']}',
                  style: TextStyle(color: context.lw.textMuted, fontSize: 16),
                ),
                const SizedBox(height: 4),
                Text(
                  shillings(payment['amount']),
                  style: TextStyle(
                    color: context.lw.text,
                    fontSize: 34,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 18),
                Divider(color: context.lw.surfaceRaised),
                InfoRow(
                  'Date',
                  dateTime(payment['updated_at'] ?? payment['created_at']),
                ),
                InfoRow(payout ? 'Sent to' : 'Paid from', '${loan['pay_to']}'),
                GestureDetector(
                  onLongPress: () {
                    Clipboard.setData(ClipboardData(text: '${payment['id']}'));
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Reference copied')),
                    );
                  },
                  child: InfoRow('Reference', '${payment['id']}'),
                ),
                InfoRow(
                  'Balance left',
                  shillings(loan['balance']),
                  strong: true,
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'Keep this receipt. Quote the reference if you contact us.',
            textAlign: TextAlign.center,
            style: TextStyle(color: context.lw.textMuted, fontSize: 14),
          ),
        ],
      );
    },
  );
}
