import 'package:go_router/go_router.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_300.dart';

import '../../providers/app_state.dart';

class ApplicationsScreen extends StatefulWidget {
  final AppState appState;
  const ApplicationsScreen({super.key, required this.appState});
  @override
  State<ApplicationsScreen> createState() => _ApplicationsScreenState();
}

class _ApplicationsScreenState extends State<ApplicationsScreen> {
  bool _busy = false;
  String? _error;
  @override
  void initState() {
    super.initState();
    widget.appState.refreshDashboard();
  }

  Future<void> _offer(Map<String, dynamic> application) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final current = await widget.appState.api.request(
        'GET',
        '/v1/loan-applications/${application['id']}',
      ) as Map<String, dynamic>;
      if (!mounted) return;
      final offer = current['offer'] as Map<String, dynamic>?;
      if (current['status'] != 'approved' || offer == null) {
        await widget.appState.refreshDashboard();
        return;
      }
      final quote = offer['quote'] as Map<String, dynamic>;
      final accepted = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Review your offer'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Receive: ${quote['currency']} ${quote['amount_received']}',
                ),
                Text(
                  'Total repayment: ${quote['currency']} ${quote['total_repayable']}',
                ),
                Text(
                  'Interest: ${quote['currency']} ${quote['total_interest']}',
                ),
                Text('Expires: ${offer['expires_at']}'),
                const SizedBox(height: 12),
                for (final instalment in quote['instalments'] as List)
                  Text(
                    '${instalment['due_date']}: ${quote['currency']} ${instalment['amount']}',
                  ),
                const SizedBox(height: 12),
                Text(offer['confirmation_text_required'] as String),
                const SizedBox(height: 12),
                const Text(
                  'Acceptance records your agreement. Funds have not been disbursed.',
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Accept offer'),
            ),
          ],
        ),
      );
      if (accepted != true) return;
      await widget.appState.api.request(
        'POST',
        '/v1/loan-applications/${application['id']}/offer/acceptance',
        idempotent: true,
        body: {
          'quote_total_repayable': quote['total_repayable'],
          'confirmation_text': offer['confirmation_text_required'],
        },
      );
      await widget.appState.refreshDashboard();
      if (mounted) context.go('/dashboard/credit');
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.appState,
    builder: (context, _) => Scaffold(
      appBar: AppBar(
        title: const Text('My applications'),
        actions: [
          IconButton(
            onPressed: _busy ? null : widget.appState.refreshDashboard,
            icon: const Icon(LucideIcons300.refreshCw),
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: widget.appState.refreshDashboard,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(24),
          children: [
            if (_busy) const LinearProgressIndicator(),
            if (widget.appState.nextApplicationsCursor != null)
              TextButton(
                onPressed: widget.appState.loadMoreApplications,
                child: const Text('Load more applications'),
              ),
            if (_error != null || widget.appState.dashboardError != null)
              Text(_error ?? widget.appState.dashboardError!),
            if (widget.appState.applications.isEmpty)
              const Text('No applications to display. Pull down to refresh.'),
            for (final application in widget.appState.applications)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${application['currency']} ${application['amount']}',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      Text(
                        '${application['product_id']} · ${application['term']} ${application['term_unit']}(s)',
                      ),
                      Text(
                        'Status: ${(application['status'] as String).replaceAll('_', ' ')}',
                      ),
                      Text('Submitted: ${application['submitted_at']}'),
                      if (application['status'] == 'approved')
                        FilledButton(
                          onPressed: _busy ? null : () => _offer(application),
                          child: const Text('Review offer'),
                        ),
                      if (application['status'] == 'offer_accepted')
                        TextButton(
                          onPressed: () => context.go('/dashboard/credit'),
                          child: const Text('Offer accepted. See your loan'),
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}
