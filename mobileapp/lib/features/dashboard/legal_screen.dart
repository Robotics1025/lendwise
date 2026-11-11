import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';

import '../../core/widgets/detail_page.dart';
import '../../core/widgets/lendwise_ui.dart';

/// A legal document shipped as a Markdown asset in `assets/legal/`.
enum LegalDocument {
  privacy('privacy', 'Privacy policy', 'privacy_policy', LucideIcons400.shield),
  terms(
    'terms',
    'Terms & conditions',
    'terms_and_conditions',
    LucideIcons400.badgeCheck,
  ),
  dataProtection(
    'data-protection',
    'Data protection',
    'data_protection',
    LucideIcons400.lockKeyhole,
  ),
  loanAgreement(
    'loan-agreement',
    'Loan agreement',
    'loan_agreement',
    LucideIcons400.fileSignature,
  );

  final String slug;
  final String title;
  final String file;
  final IconData icon;
  const LegalDocument(this.slug, this.title, this.file, this.icon);

  String get asset => 'assets/legal/$file.md';
  String get route => '/legal/$slug';

  static LegalDocument? bySlug(String? slug) {
    for (final document in values) {
      if (document.slug == slug) return document;
    }
    return null;
  }
}

/// One block of a Markdown document.
typedef MarkdownBlock = ({String kind, String text});

/// Splits the Markdown our legal team writes into headings, paragraphs and list items.
List<MarkdownBlock> parseMarkdown(String source) {
  final blocks = <MarkdownBlock>[];
  final paragraph = <String>[];
  void flush() {
    if (paragraph.isEmpty) return;
    blocks.add((kind: 'p', text: paragraph.join(' ')));
    paragraph.clear();
  }

  for (final raw in source.split('\n')) {
    final line = raw.trimRight();
    final trimmed = line.trim();
    final heading = RegExp(r'^(#{1,6})\s+(.*)$').firstMatch(trimmed);
    final bullet = RegExp(r'^[-*+]\s+(.*)$').firstMatch(trimmed);
    final numbered = RegExp(r'^(\d+)[.)]\s+(.*)$').firstMatch(trimmed);
    if (trimmed.isEmpty) {
      flush();
    } else if (heading != null) {
      flush();
      blocks.add((kind: 'h${heading[1]!.length}', text: heading[2]!));
    } else if (bullet != null) {
      flush();
      blocks.add((kind: 'li', text: bullet[1]!));
    } else if (numbered != null) {
      flush();
      blocks.add((kind: 'ol${numbered[1]}', text: numbered[2]!));
    } else if (RegExp(r'^(-{3,}|\*{3,})$').hasMatch(trimmed)) {
      flush();
      blocks.add((kind: 'hr', text: ''));
    } else {
      paragraph.add(trimmed);
    }
  }
  flush();
  return blocks;
}

/// Bold (`**`), italic (`*`/`_`) and code spans as styled text; links show their label.
List<InlineSpan> inlineSpans(String text, TextStyle base) {
  final spans = <InlineSpan>[];
  final pattern = RegExp(
    r'\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|`(.+?)`|\[(.+?)\]\((.+?)\)',
  );
  var index = 0;
  for (final match in pattern.allMatches(text)) {
    if (match.start > index) {
      spans.add(TextSpan(text: text.substring(index, match.start)));
    }
    if (match[1] != null || match[2] != null) {
      spans.add(
        TextSpan(
          text: match[1] ?? match[2],
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
      );
    } else if (match[3] != null || match[4] != null) {
      spans.add(
        TextSpan(
          text: match[3] ?? match[4],
          style: const TextStyle(fontStyle: FontStyle.italic),
        ),
      );
    } else if (match[5] != null) {
      spans.add(
        TextSpan(
          text: match[5],
          style: const TextStyle(fontFamily: 'monospace'),
        ),
      );
    } else {
      spans.add(
        TextSpan(
          text: match[6],
          style: const TextStyle(decoration: TextDecoration.underline),
        ),
      );
    }
    index = match.end;
  }
  if (index < text.length) spans.add(TextSpan(text: text.substring(index)));
  return [TextSpan(style: base, children: spans)];
}

class MarkdownView extends StatelessWidget {
  final String source;
  const MarkdownView(this.source, {super.key});

  @override
  Widget build(BuildContext context) {
    final body = TextStyle(color: context.lw.text, fontSize: 16, height: 1.55);
    Widget rich(String text, TextStyle style) =>
        Text.rich(TextSpan(children: inlineSpans(text, style)));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final block in parseMarkdown(source))
          switch (block.kind) {
            'h1' => Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: rich(
                block.text,
                body.copyWith(fontSize: 26, fontWeight: FontWeight.w700),
              ),
            ),
            'h2' || 'h3' => Padding(
              padding: const EdgeInsets.only(top: 16, bottom: 8),
              child: rich(
                block.text,
                body.copyWith(
                  fontSize: block.kind == 'h2' ? 20 : 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            'li' => Padding(
              padding: const EdgeInsets.only(left: 4, bottom: 6),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('•  ', style: body),
                  Expanded(child: rich(block.text, body)),
                ],
              ),
            ),
            'hr' => Divider(height: 28, color: context.lw.surfaceRaised),
            final kind when kind.startsWith('ol') => Padding(
              padding: const EdgeInsets.only(left: 4, bottom: 6),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${kind.substring(2)}.  ', style: body),
                  Expanded(child: rich(block.text, body)),
                ],
              ),
            ),
            final kind when kind.startsWith('h') => Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 6),
              child: rich(
                block.text,
                body.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            _ => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: rich(block.text, body),
            ),
          },
      ],
    );
  }
}

/// Shows one legal document from its Markdown asset.
class LegalScreen extends StatelessWidget {
  final LegalDocument document;
  const LegalScreen({super.key, required this.document});

  @override
  Widget build(BuildContext context) => DetailPage(
    title: document.title,
    children: [
      FutureBuilder<String>(
        future: DefaultAssetBundle.of(context).loadString(document.asset),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const ErrorLine('This document could not be opened.');
          }
          if (!snapshot.hasData) return const LoadingView();
          return MarkdownView(snapshot.data!);
        },
      ),
    ],
  );
}

/// All legal documents in one list.
class LegalIndexScreen extends StatelessWidget {
  const LegalIndexScreen({super.key});

  @override
  Widget build(BuildContext context) => DetailPage(
    title: 'Legal',
    subtitle: 'How we lend, and how we look after your data.',
    children: [
      for (final document in LegalDocument.values)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: LwCard(
            onTap: () => context.push(document.route),
            child: Row(
              children: [
                Icon(document.icon, color: context.lw.brandGreenText),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    document.title,
                    style: TextStyle(
                      color: context.lw.text,
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Icon(LucideIcons400.chevronRight, color: context.lw.textMuted),
              ],
            ),
          ),
        ),
    ],
  );
}
