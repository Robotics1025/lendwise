import 'credit_api.dart';

/// A help article the assistant's answer came from.
class AssistantSource {
  final String slug;
  final String title;
  const AssistantSource({required this.slug, required this.title});

  static List<AssistantSource> listFrom(Object? json) => [
    for (final item in json is List ? json : const [])
      if (item is Map)
        AssistantSource(slug: '${item['slug']}', title: '${item['title']}'),
  ];
}

/// Something the assistant offers to do next.
class AssistantAction {
  static const openTicket = 'open_ticket';
  static const openScreen = 'open_screen';
  static const chooseTopic = 'choose_topic';

  final String kind;
  final String label;
  final String value;
  const AssistantAction({
    required this.kind,
    required this.label,
    required this.value,
  });

  static List<AssistantAction> listFrom(Object? json) => [
    for (final item in json is List ? json : const [])
      if (item is Map)
        AssistantAction(
          kind: '${item['kind']}',
          label: '${item['label']}',
          value: '${item['value'] ?? ''}',
        ),
  ];
}

/// One message of an assistant conversation, from either side.
class AssistantMessage {
  final bool mine;
  final String text;
  final DateTime at;
  final List<AssistantSource> sources;
  final List<AssistantAction> actions;

  /// The support ticket this was handed to, when the assistant passed it to our team.
  final String? ticketId;

  const AssistantMessage({
    required this.mine,
    required this.text,
    required this.at,
    this.sources = const [],
    this.actions = const [],
    this.ticketId,
  });

  factory AssistantMessage.fromJson(Map<dynamic, dynamic> json, {bool? mine}) {
    final handoff = json['handoff'];
    final ticket = handoff is Map ? handoff['ticket_id'] : null;
    return AssistantMessage(
      mine: mine ?? json['role'] == 'borrower',
      text: '${json['text'] ?? ''}',
      at: DateTime.tryParse('${json['at']}')?.toLocal() ?? DateTime.now(),
      sources: AssistantSource.listFrom(json['sources']),
      actions: AssistantAction.listFrom(json['actions']),
      ticketId: ticket == null ? null : '$ticket',
    );
  }
}

/// The assistant's answer to one message.
class AssistantReply {
  final String conversationId;
  final AssistantMessage message;

  /// What the conversation is about, as the API names support categories, once known.
  final String? topic;
  const AssistantReply({
    required this.conversationId,
    required this.message,
    this.topic,
  });
}

const _unexpected = ApiException(
  'The service returned an unexpected response. Please retry.',
);

/// The borrower's help assistant.
class AssistantApi {
  final CreditApi api;
  const AssistantApi(this.api);

  /// Sends [text]. With no [conversationId] a conversation starts; an empty [text] then
  /// returns the greeting and its topics.
  Future<AssistantReply> send({
    required String? conversationId,
    required String text,
  }) async {
    final data = await api.request(
      'POST',
      '/v1/me/assistant/messages',
      idempotent: true,
      body: {'conversation_id': conversationId, 'text': text},
    );
    if (data is! Map ||
        data['conversation_id'] is! String ||
        data['reply'] is! Map) {
      throw _unexpected;
    }
    final topic = data['topic'];
    return AssistantReply(
      conversationId: data['conversation_id'] as String,
      message: AssistantMessage.fromJson(data['reply'] as Map, mine: false),
      topic: topic is String ? topic : null,
    );
  }

  /// The messages of a conversation so far, oldest first.
  Future<List<AssistantMessage>> conversation(String id) async {
    final data = await api.request(
      'GET',
      '/v1/me/assistant/conversations/${Uri.encodeComponent(id)}',
    );
    if (data is! Map || data['messages'] is! List) throw _unexpected;
    return [
      for (final item in data['messages'] as List)
        if (item is Map) AssistantMessage.fromJson(item),
    ];
  }
}
