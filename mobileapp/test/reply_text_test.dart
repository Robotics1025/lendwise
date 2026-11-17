import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/features/support/reply_text.dart';

void main() {
  const bold = TextStyle(fontWeight: FontWeight.w700);

  test('bold markers become bold text and are never shown', () {
    final spans = replySpans(
      'Open the **Home** tab and tap **Borrow**.',
      bold: bold,
    );
    final texts = spans.map((s) => (s as TextSpan).text).toList();
    expect(texts, ['Open the ', 'Home', ' tab and tap ', 'Borrow', '.']);
    expect((spans[1] as TextSpan).style, bold);
    expect(plainReply('Open the **Home** tab'), 'Open the Home tab');
  });

  test('headings, list marks and stray stars are cleaned', () {
    expect(
      plainReply('## Steps\n* Open Home\n- Tap Borrow\nA lone ** mark'),
      'Steps\n• Open Home\n• Tap Borrow\nA lone  mark',
    );
  });

  test('plain text is unchanged', () {
    expect(plainReply('Hello, how can I help?'), 'Hello, how can I help?');
  });
}
