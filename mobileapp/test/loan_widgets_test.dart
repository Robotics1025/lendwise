import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/features/dashboard/loan_widgets.dart';

void main() {
  test('dates read as day, short month, year', () {
    expect(shortDate('2026-12-01'), '01 Dec 2026');
    expect(shortDate(null), '');
  });

  test('headline follows the loan state', () {
    expect(
      loanHeadline({'status': 'awaiting_payout', 'payout_status': 'held'}),
      'Approved. We will send your money soon.',
    );
    expect(
      loanHeadline({'status': 'active', 'days_overdue': 3}),
      '3 days overdue',
    );
    expect(
      loanHeadline({
        'status': 'active',
        'days_overdue': 0,
        'next_due_date': '2026-12-01',
      }),
      'Next payment 01 Dec 2026',
    );
    expect(loanHeadline({'status': 'repaid'}), 'Fully repaid. Thank you!');
  });
}
