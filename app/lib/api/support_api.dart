import 'credit_api.dart';

/// One message in a support ticket.
class TicketMessage {
  const TicketMessage({required this.author, required this.body, required this.at, this.authorName});

  /// "borrower", "staff" or "system".
  final String author;
  final String? authorName;
  final String body;
  final DateTime at;

  bool get mine => author == 'borrower';

  factory TicketMessage.fromJson(Map<dynamic, dynamic> j) => TicketMessage(
        author: '${j['author']}',
        authorName: j['author_name'] as String?,
        body: '${j['body'] ?? ''}',
        at: DateTime.tryParse('${j['created_at']}')?.toLocal() ?? DateTime.now(),
      );
}

/// A support ticket: a chat with the LendWise team (ADR 0016).
class Ticket {
  const Ticket({required this.id, required this.reference, required this.status, this.messages = const []});

  final String id;
  final String reference;

  /// "open", "answered" or "closed".
  final String status;
  final List<TicketMessage> messages;

  factory Ticket.fromJson(Map<dynamic, dynamic> j) => Ticket(
        id: '${j['id']}',
        reference: '${j['reference']}',
        status: '${j['status']}',
        messages: [
          for (final m in (j['messages'] as List? ?? const []))
            if (m is Map) TicketMessage.fromJson(m),
        ],
      );
}

/// Support tickets for the signed-in borrower.
class SupportApi {
  const SupportApi(this.api);

  final CreditApi api;

  /// The most recent ticket that is not closed, if any.
  Future<Ticket?> openTicket() async {
    final data = await api.request('GET', '/v1/me/support/tickets') as Map;
    for (final t in (data['items'] as List? ?? const [])) {
      if (t is Map && t['status'] != 'closed') return ticket('${t['id']}');
    }
    return null;
  }

  Future<Ticket> ticket(String id) async =>
      Ticket.fromJson(await api.request('GET', '/v1/me/support/tickets/${Uri.encodeComponent(id)}') as Map);

  /// Starts a ticket with the borrower's first [message].
  Future<Ticket> start(String message, {String category = 'other'}) async {
    final t = message.trim();
    final subject = t.length <= 80 ? t : '${t.substring(0, 77)}...';
    final created = await api.request(
      'POST',
      '/v1/me/support/tickets',
      idempotent: true,
      body: {'category': category, 'subject': subject.length < 3 ? 'Help request' : subject, 'message': t},
    ) as Map;
    return ticket('${created['id']}');
  }

  Future<void> send(String ticketId, String body) => api.request(
        'POST',
        '/v1/me/support/tickets/${Uri.encodeComponent(ticketId)}/messages',
        idempotent: true,
        body: {'body': body.trim()},
      );
}
