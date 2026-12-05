import 'package:flutter/widgets.dart';

/// Assistant replies can come back with light Markdown (`**bold**`, `# heading`, `* item`).
/// The chat shows it as clean text: bold stays bold, list marks become bullets, and no stray
/// symbols are shown to the borrower.

final _bold = RegExp(r'\*\*(.+?)\*\*|__(.+?)__');
final _heading = RegExp(r'^\s{0,3}#{1,6}\s+');
final _bullet = RegExp(r'^(\s*)[*\-+]\s+');

String _cleanLine(String line) => line
    .replaceFirst(_heading, '')
    .replaceFirstMapped(_bullet, (m) => '${m[1]}• ')
    .replaceAll('`', '');

/// The reply split into plain and bold runs, ready for `Text.rich`.
List<InlineSpan> replySpans(String text, {required TextStyle bold}) {
  final cleaned = text.split('\n').map(_cleanLine).join('\n');
  final spans = <InlineSpan>[];
  var at = 0;
  for (final match in _bold.allMatches(cleaned)) {
    if (match.start > at) {
      spans.add(TextSpan(text: cleaned.substring(at, match.start)));
    }
    spans.add(TextSpan(text: match[1] ?? match[2], style: bold));
    at = match.end;
  }
  if (at < cleaned.length) spans.add(TextSpan(text: cleaned.substring(at)));
  return spans
      .map(
        (s) => s is TextSpan && s.style == null
            ? TextSpan(text: s.text!.replaceAll('**', ''))
            : s,
      )
      .toList();
}

/// The reply as one plain string (for screen readers and copying).
String plainReply(String text) => replySpans(
  text,
  bold: const TextStyle(),
).map((s) => (s as TextSpan).text ?? '').join();
