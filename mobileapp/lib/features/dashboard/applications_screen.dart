import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';
import '../../providers/app_state.dart';
import 'home_screen.dart';
import 'loan_widgets.dart';

/// The words and tone for an application's status.
(String, Tone) applicationStatus(Object? status) => switch (status) {
  'submitted' => ('Received', Tone.neutral),
  'in_review' => ('In review', Tone.neutral),
  'approved' => ('Offer ready', Tone.positive),
  'offer_accepted' => ('Accepted', Tone.positive),
  'rejected' => ('Not approved', Tone.danger),
  'offer_expired' => ('Offer expired', Tone.warning),
  _ => ('$status'.replaceAll('_', ' '), Tone.neutral),
};

class ApplicationsScreen extends StatefulWidget {
  final AppState appState;
  const ApplicationsScreen({super.key, required this.appState});
  @override
  State<ApplicationsScreen> createState() => _ApplicationsScreenState();
}

class _ApplicationsScreenState extends State<ApplicationsScreen> {
  @override
  void initState() {
    super.initState();
    widget.appState.refreshDashboard();
  }

  Widget _card(Map<String, dynamic> application) {
    final (label, tone) = applicationStatus(application['status']);
    final status = application['status'];
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: LwCard(
        key: ValueKey('application-${application['id']}'),
        onTap: status == 'approved'
            ? () => context.push('/applications/${application['id']}')
            : status == 'offer_accepted'
            ? () => context.go('/dashboard/credit')
            : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    shillings(application['amount']),
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                StatusChip(label, tone: tone),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'For ${application['term']} ${application['term_unit']}s · applied ${shortDate(application['submitted_at'])}',
              style: TextStyle(color: context.lw.textMuted, fontSize: 14),
            ),
            if (status == 'approved') ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  Text(
                    'Review your offer',
                    style: TextStyle(
                      color: context.lw.brandGreenText,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Icon(
                    LucideIcons300.arrowRight,
                    size: 18,
                    color: context.lw.brandGreenText,
                  ),
                ],
              ),
            ],
            if (status == 'rejected') ...[
              const SizedBox(height: 10),
              Text(
                'We could not approve this one. Repaying on time and keeping your details up to date helps next time.',
                style: TextStyle(color: context.lw.textMuted, fontSize: 14),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) {
      final state = widget.appState;
      return DetailPage(
        title: 'My applications',
        onRefresh: state.refreshDashboard,
        children: [
          if (state.dashboardError != null) ErrorLine(state.dashboardError),
          if (state.applications.isEmpty)
            EmptyState(
              icon: LucideIcons300.fileText,
              title: 'No applications yet',
              body: 'When you apply for a loan you can follow it here.',
              action: PrimaryButton(
                label: 'Draw now',
                onPressed: () => startBorrowing(context, state),
              ),
            ),
          for (final application in state.applications) _card(application),
          if (state.nextApplicationsCursor != null)
            TextButton(
              onPressed: state.loadMoreApplications,
              child: Text(
                'Show older applications',
                style: TextStyle(color: context.lw.brandGreenText),
              ),
            ),
        ],
      );
    },
  );
}
