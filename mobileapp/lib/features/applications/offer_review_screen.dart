import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../data/credit_api.dart';
import '../../providers/app_state.dart';
import '../dashboard/applications_screen.dart';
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
      if (mounted) context.go('/dashboard/home');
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

  static const _steps = [
    'Application received',
    'Reviewed by our team',
    'Offer ready',
    'Offer accepted',
  ];

  static int _reached(String status) => switch (status) {
    'submitted' => 0,
    'in_review' => 1,
    'approved' || 'rejected' || 'offer_expired' => 2,
    'offer_accepted' => 3,
    _ => 0,
  };

  String _term(Map<String, dynamic> application) {
    final term = application['term'];
    final unit = '${application['term_unit']}';
    return '$term ${term == 1 ? unit : '${unit}s'}';
  }

  /// The facts of the application and how far it has got, for every status.
  List<Widget> _summary(Map<String, dynamic> application) {
    final status = '${application['status']}';
    final (label, tone) = applicationStatus(status);
    final reached = _reached(status);
    final decision = application['decision'] as Map<String, dynamic>?;
    final applicant = application['applicant'] as Map<String, dynamic>?;
    final closed = status == 'rejected' || status == 'offer_expired';
    return [
      LwCard(
        padding: const EdgeInsets.all(22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Amount requested',
                    style: TextStyle(color: context.lw.textMuted, fontSize: 15),
                  ),
                ),
                StatusChip(label, tone: tone),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              shillings(application['amount']),
              style: TextStyle(
                color: context.lw.text,
                fontSize: 32,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 18),
            for (final (index, title) in _steps.indexed)
              _StepRow(
                title: index == 2 && status == 'rejected'
                    ? 'Not approved'
                    : index == 2 && status == 'offer_expired'
                    ? 'Offer expired'
                    : title,
                date: switch (index) {
                  0 => shortDate(application['submitted_at']),
                  2 when decision != null => shortDate(decision['decided_at']),
                  _ => '',
                },
                done: index <= reached,
                failed: index == 2 && closed,
                last: index == _steps.length - 1,
              ),
          ],
        ),
      ),
      const SizedBox(height: 14),
      _box([
        InfoRow('Repay in', _term(application)),
        if (applicant?['purpose'] != null)
          InfoRow('Purpose', '${applicant!['purpose']}'),
        InfoRow('Applied on', shortDate(application['submitted_at'])),
        InfoRow('Reference', lendwiseRef(application['id'])),
      ]),
    ];
  }

  /// What happens next, for an application without an offer to review.
  List<Widget> _next(Map<String, dynamic> application) {
    switch ('${application['status']}') {
      case 'offer_accepted':
        return [
          const NoticeBanner(
            icon: LucideIcons400.badgeCheck,
            tone: Tone.positive,
            message: 'You accepted this offer. Follow your loan on Home.',
          ),
          const SizedBox(height: 18),
          PrimaryButton(
            label: 'Go to Home',
            onPressed: () => context.go('/dashboard/home'),
          ),
        ];
      case 'rejected':
        return [
          const NoticeBanner(
            icon: LucideIcons400.circleAlert,
            tone: Tone.danger,
            message: 'We could not approve this application. You can apply again later.',
          ),
          const SizedBox(height: 18),
          PrimaryButton(
            label: 'Back to Home',
            onPressed: () => context.go('/dashboard/home'),
          ),
        ];
      case 'offer_expired':
        return const [
          NoticeBanner(
            icon: LucideIcons400.timer,
            tone: Tone.warning,
            message: 'This offer expired before it was accepted. You can apply again.',
          ),
        ];
      default:
        final due = shortDate(application['sla_due_at']);
        return [
          NoticeBanner(
            icon: LucideIcons400.hourglass,
            tone: Tone.neutral,
            message:
                'Our team is reviewing your application. Expect a decision by $due. We will notify you.',
          ),
        ];
    }
  }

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
    final status = '${application['status']}';
    final summary = _summary(application);
    if (status != 'approved' || offer == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ...summary,
          const SizedBox(height: 18),
          ..._next(application),
        ],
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
        ...summary,
        const SizedBox(height: 22),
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
            icon: LucideIcons400.timer,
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
        const SizedBox(height: 8),
        Text(
          'You can repay early at any time. Accepting records your agreement; the money is sent after that.',
          style: TextStyle(color: context.lw.textMuted, fontSize: 14),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final offer = _application?['offer'] as Map<String, dynamic>?;
    final open = _application?['status'] == 'approved' && offer != null;
    return DetailPage(
      title: open ? 'Your offer' : 'Application',
      subtitle: open
          ? 'Check every amount before you accept.'
          : 'Where your application has got to.',
      onRefresh: _load,
      bottom: open ? _actions(offer) : null,
      children: [_body()],
    );
  }

  /// The confirmation and the buttons stay fixed at the bottom while the offer scrolls.
  Widget _actions(Map<String, dynamic> offer) {
    final expires = DateTime.tryParse('${offer['expires_at']}');
    final expired = expires != null && !expires.isAfter(widget.clock().toUtc());
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CheckboxListTile(
          key: const ValueKey('offer-confirm'),
          dense: true,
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
            style: TextStyle(
              color: context.lw.text,
              fontSize: 14,
              height: 1.35,
            ),
          ),
        ),
        ErrorLine(_error),
        const SizedBox(height: 6),
        Row(
          children: [
            TextButton(
              onPressed: _busy ? null : _decline,
              child: Text(
                'Decline',
                style: TextStyle(color: context.lw.danger, fontSize: 16),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: PrimaryButton(
                label: 'Accept offer',
                busy: _busy,
                onPressed: _confirmed && !expired ? () => _accept(offer) : null,
                disabledReason: expired
                    ? 'This offer has expired.'
                    : 'Tick the confirmation above to accept.',
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// A short reference for an application or loan id, for support calls.
String lendwiseRef(Object? id) {
  final letters = '$id'.replaceAll(RegExp(r'[^0-9A-Za-z]'), '');
  return (letters.length > 8 ? letters.substring(0, 8) : letters).toUpperCase();
}

class _StepRow extends StatelessWidget {
  final String title;
  final String date;
  final bool done;
  final bool failed;
  final bool last;
  const _StepRow({
    required this.title,
    required this.date,
    required this.done,
    required this.failed,
    required this.last,
  });

  @override
  Widget build(BuildContext context) {
    final color = failed
        ? context.lw.danger
        : done
        ? context.lw.brandGreenText
        : context.lw.textMuted.withValues(alpha: 0.5);
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Column(
            children: [
              Icon(
                failed
                    ? LucideIcons400.circleX
                    : done
                    ? LucideIcons400.circleCheck
                    : LucideIcons400.circle,
                color: color,
                size: 22,
              ),
              if (!last)
                Expanded(
                  child: Container(
                    width: 2,
                    margin: const EdgeInsets.symmetric(vertical: 2),
                    color: done
                        ? context.lw.brandGreenText.withValues(alpha: 0.5)
                        : context.lw.surfaceRaised,
                  ),
                ),
            ],
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : 16),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      style: TextStyle(
                        color: done || failed
                            ? context.lw.text
                            : context.lw.textMuted,
                        fontSize: 16,
                        fontWeight: done ? FontWeight.w600 : FontWeight.w400,
                      ),
                    ),
                  ),
                  if (date.isNotEmpty)
                    Text(
                      date,
                      style: TextStyle(
                        color: context.lw.textMuted,
                        fontSize: 14,
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
