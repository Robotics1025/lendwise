import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../dashboard/loan_widgets.dart';

/// "2 days 4 h", "3 h 12 min" or "12 min 5 s" until an offer expires.
String timeLeft(Duration left) {
  if (left.isNegative || left == Duration.zero) return 'Expired';
  final days = left.inDays;
  final hours = left.inHours % 24;
  final minutes = left.inMinutes % 60;
  final seconds = left.inSeconds % 60;
  if (days > 0) return '$days ${days == 1 ? 'day' : 'days'} $hours h';
  if (left.inHours > 0) return '${left.inHours} h $minutes min';
  return '$minutes min $seconds s';
}

/// The approved offer in full, with accept and decline.
class OfferReviewScreen extends StatefulWidget {
  final AppState appState;
  final String applicationId;
  final DateTime Function() clock;
  const OfferReviewScreen({
    super.key,
    required this.appState,
    required this.applicationId,
    this.clock = DateTime.now,
  });

  @override
  State<OfferReviewScreen> createState() => _OfferReviewScreenState();
}

class _OfferReviewScreenState extends State<OfferReviewScreen> {
  Map<String, dynamic>? _application;
  String? _error;
  bool _busy = false;
  bool _confirmed = false;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _load();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final application = await widget.appState.api.request(
        'GET',
        '/v1/loan-applications/${widget.applicationId}',
      );
      if (mounted) {
        setState(() => _application = application as Map<String, dynamic>);
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Check your connection and try again.');
      }
    }
  }

  Future<void> _accept(Map<String, dynamic> offer) async {
    final quote = offer['quote'] as Map<String, dynamic>;
    final sure = await confirmSheet(
      context,
      title: 'Accept this offer?',
      body:
          'You agree to repay ${shillings(quote['total_repayable'])} on the dates shown. We then send ${shillings(quote['amount_received'])} to your Mobile Money number.',
      confirm: 'Yes, accept',
      cancel: 'Go back',
    );
    if (!sure || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.appState.api.request(
        'POST',
        '/v1/loan-applications/${widget.applicationId}/offer/acceptance',
        idempotent: true,
        body: {
          'quote_total_repayable': quote['total_repayable'],
          'confirmation_text': offer['confirmation_text_required'],
        },
      );
      await widget.appState.refreshDashboard();
      if (mounted) context.go('/dashboard/credit');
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

  Future<void> _decline() async {
    final sure = await confirmSheet(
      context,
      title: 'Decline this offer?',
      body: 'Nothing will be sent and you will owe nothing. The offer closes when it expires, and you can apply again whenever you are ready.',
      confirm: 'Decline offer',
      cancel: 'Keep reviewing',
      destructive: true,
    );
    if (sure && mounted) context.go('/dashboard/home');
  }

  Widget _box(List<Widget> children) => Container(
    padding: const EdgeInsets.all(18),
    decoration: BoxDecoration(
      color: context.lw.surfaceRaised,
      borderRadius: BorderRadius.circular(18),
    ),
    child: Column(children: children),
  );

  Widget _body() {
    final application = _application;
    if (application == null) {
      return _error == null
          ? const Padding(
              padding: EdgeInsets.only(top: 80),
              child: LoadingView(),
            )
          : Column(
              children: [
                ErrorLine(_error),
                const SizedBox(height: 16),
                PrimaryButton(label: 'Try again', onPressed: _load),
              ],
            );
    }
    final offer = application['offer'] as Map<String, dynamic>?;
    if (application['status'] == 'offer_accepted') {
      return EmptyState(
        icon: LucideIcons300.badgeCheck,
        title: 'You accepted this offer',
        body: 'Follow your loan from the Credit tab.',
        action: PrimaryButton(
          label: 'Go to Credit',
          onPressed: () => context.go('/dashboard/credit'),
        ),
      );
    }
    if (application['status'] != 'approved' || offer == null) {
      return EmptyState(
        icon: LucideIcons300.hourglass,
        title: application['status'] == 'offer_expired'
            ? 'This offer has expired'
            : 'No offer to review yet',
        body: 'You can follow every application in My applications.',
        action: PrimaryButton(
          label: 'My applications',
          onPressed: () => context.go('/dashboard/menu/applications'),
        ),
      );
    }
    final quote = offer['quote'] as Map<String, dynamic>;
    final fees = (quote['fees'] as List? ?? const [])
        .cast<Map<String, dynamic>>();
    final instalments = (quote['instalments'] as List? ?? const [])
        .cast<Map<String, dynamic>>();
    final expires = DateTime.tryParse('${offer['expires_at']}');
    final left = expires?.difference(widget.clock().toUtc());
    final expired = left != null && left <= Duration.zero;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LwCard(
          padding: const EdgeInsets.all(22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'You receive',
                style: TextStyle(color: context.lw.textMuted, fontSize: 15),
              ),
              const SizedBox(height: 4),
              Text(
                shillings(quote['amount_received']),
                style: TextStyle(
                  color: context.lw.text,
                  fontSize: 34,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Total to repay ${shillings(quote['total_repayable'])}',
                style: TextStyle(
                  color: context.lw.brandGreenText,
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (left != null)
          NoticeBanner(
            key: const ValueKey('offer-expiry'),
            icon: LucideIcons300.timer,
            tone: expired
                ? Tone.danger
                : left.inHours < 24
                ? Tone.warning
                : Tone.positive,
            message: expired
                ? 'This offer has expired.'
                : 'Offer expires in ${timeLeft(left)}',
          ),
        const SizedBox(height: 14),
        _box([
          InfoRow('Loan amount', shillings(quote['principal'])),
          InfoRow('Sent to you', shillings(quote['amount_received'])),
          for (final fee in fees)
            InfoRow('${fee['name']}', shillings(fee['amount'])),
          InfoRow('Interest', shillings(quote['total_interest'])),
          Divider(color: context.lw.textMuted.withValues(alpha: 0.25)),
          InfoRow(
            'Total to repay',
            shillings(quote['total_repayable']),
            strong: true,
          ),
        ]),
        const SizedBox(height: 22),
        Text(
          'Payment plan',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 19,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        for (final instalment in instalments)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: CircleAvatar(
              radius: 17,
              backgroundColor: context.toneWash(Tone.positive),
              child: Text(
                '${instalment['number']}',
                style: TextStyle(
                  color: context.lw.brandGreenText,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            title: Text(
              shillings(instalment['amount']),
              style: TextStyle(
                color: context.lw.text,
                fontWeight: FontWeight.w600,
              ),
            ),
            trailing: Text(
              shortDate(instalment['due_date']),
              style: TextStyle(color: context.lw.textMuted),
            ),
          ),
        const SizedBox(height: 14),
        Text(
          'Please confirm',
          style: TextStyle(
            color: context.lw.text,
            fontSize: 19,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        CheckboxListTile(
          key: const ValueKey('offer-confirm'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          activeColor: context.lw.brandMint,
          checkColor: context.lw.brandNavy,
          value: _confirmed,
          onChanged: expired
              ? null
              : (value) => setState(() => _confirmed = value ?? false),
          title: Text(
            '${offer['confirmation_text_required']}',
            style: TextStyle(color: context.lw.text, fontSize: 15, height: 1.4),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'You can repay early at any time. Accepting records your agreement; the money is sent after that.',
          style: TextStyle(color: context.lw.textMuted, fontSize: 14),
        ),
        ErrorLine(_error),
        const SizedBox(height: 22),
        PrimaryButton(
          label: 'Accept offer',
          busy: _busy,
          onPressed: _confirmed && !expired ? () => _accept(offer) : null,
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: _busy ? null : _decline,
          child: Text(
            'Decline',
            style: TextStyle(color: context.lw.danger, fontSize: 16),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => DetailPage(
    title: 'Your offer',
    subtitle: 'Check every amount before you accept.',
    onRefresh: _load,
    children: [_body()],
  );
}
