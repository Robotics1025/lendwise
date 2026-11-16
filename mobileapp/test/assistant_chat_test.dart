import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lendwise_mobile/data/assistant_api.dart';
import 'package:lendwise_mobile/data/credit_api.dart';
import 'package:lendwise_mobile/data/push_messaging.dart';
import 'package:lendwise_mobile/features/support/help_chat.dart';
import 'package:lendwise_mobile/providers/app_state.dart';

import 'support/fake_backend.dart';

const _messages = 'POST /v1/me/assistant/messages';

Map<String, dynamic> reply(
  String text, {
  String conversation = 'c-1',
  List<Map<String, dynamic>> sources = const [],
  List<Map<String, dynamic>> actions = const [],
  String? ticket,
  String? topic,
}) => {
  'conversation_id': conversation,
  'reply': {
    'text': text,
    'sources': sources,
    'actions': actions,
    'handoff': ticket == null ? null : {'ticket_id': ticket},
  },
  'topic': topic,
};

Map<String, dynamic> action(String kind, String label, String value) => {
  'kind': kind,
  'label': label,
  'value': value,
};

final greeting = reply(
  'Hello! What can I help you with?',
  actions: [
    action('choose_topic', 'Repaying', 'How do I repay?'),
    action('choose_topic', 'Money not received', 'I did not get my money'),
  ],
);

http.Response problem(int status, String error, String detail) =>
    http.Response(jsonEncode({'error': error, 'detail': detail}), status);

/// A backend whose assistant greets, then answers each message with [answer].
FakeBackend assistant(Object? Function(Map<String, dynamic> body) answer) {
  final backend = FakeBackend()
    ..json('GET /v1/me/support/tickets', {'items': []});
  backend.on(_messages, (request) {
    final body = jsonDecode(request.body) as Map<String, dynamic>;
    return body['text'] == '' ? greeting : answer(body);
  });
  return backend;
}

List<Map<String, dynamic>> sent(FakeBackend backend) => [
  for (final request in backend.requests)
    if (request.method == 'POST' &&
        request.url.path == '/v1/me/assistant/messages')
      jsonDecode(request.body) as Map<String, dynamic>,
];

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  void phone(WidgetTester tester) {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
  }

  Future<void> open(WidgetTester tester, AppState state) async {
    phone(tester);
    await tester.pumpWidget(
      routed(probeRouter(Scaffold(body: SupportTab(appState: state)))),
    );
    await settle(tester);
  }

  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  }

  Future<void> say(WidgetTester tester, String text) async {
    await tester.enterText(find.byKey(const ValueKey('assistant-input')), text);
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('assistant-send')));
    await tester.pump(const Duration(seconds: 2));
  }

  Future<void> tapKey(WidgetTester tester, String key) async {
    await tester.ensureVisible(find.byKey(ValueKey(key)));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.byKey(ValueKey(key)));
    await tester.pump(const Duration(seconds: 2));
  }

  group('AssistantApi', () {
    test(
      'posts a message with an idempotency key and reads the reply',
      () async {
        final backend = assistant(
          (_) => reply(
            'Tap Repay on Home.',
            sources: [
              {'slug': 'repaying', 'title': 'How to repay'},
            ],
            actions: [action('open_screen', 'My loans', '/loans')],
            ticket: 't-9',
            topic: 'repayment',
          ),
        );
        final result = await AssistantApi(backend.api())
            .send(conversationId: 'c-1', text: 'How do I repay?');
        expect(sent(backend).single, {
          'conversation_id': 'c-1',
          'text': 'How do I repay?',
        });
        expect(backend.requests.single.headers['Idempotency-Key'], isNotEmpty);
        expect(result.conversationId, 'c-1');
        expect(result.topic, 'repayment');
        expect(result.message.mine, isFalse);
        expect(result.message.text, 'Tap Repay on Home.');
        expect(result.message.sources.single.title, 'How to repay');
        expect(result.message.actions.single.kind, 'open_screen');
        expect(result.message.actions.single.value, '/loans');
        expect(result.message.ticketId, 't-9');
      },
    );

    test('reads a conversation back and carries the error code', () async {
      final backend = FakeBackend()
        ..json('GET /v1/me/assistant/conversations/c-1', {
          'conversation_id': 'c-1',
          'messages': [
            {
              'role': 'borrower',
              'text': 'Hi',
              'at': '2026-11-16T09:00:00Z',
              'sources': [],
              'actions': [],
            },
            {
              'role': 'assistant',
              'text': 'Hello!',
              'at': '2026-11-16T09:00:01Z',
              'sources': [],
              'actions': [action('open_ticket', 'Talk to our team', 'loan')],
            },
          ],
        })
        ..on(
          'GET /v1/me/assistant/conversations/gone',
          (_) =>
              problem(404, 'conversation_not_found', 'No such conversation.'),
        );
      final api = AssistantApi(backend.api());
      final thread = await api.conversation('c-1');
      expect(thread.map((m) => m.mine), [true, false]);
      expect(thread.last.actions.single.kind, 'open_ticket');
      await expectLater(
        api.conversation('gone'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.status, 'status', 404)
              .having((e) => e.code, 'code', 'conversation_not_found'),
        ),
      );
    });
  });

  testWidgets('Help opens with the greeting and its topics', (tester) async {
    final semantics = tester.ensureSemantics();
    final backend = assistant((_) => reply('unused'));
    phone(tester);
    await tester.pumpWidget(
      routed(
        probeRouter(AssistantChat(appState: backend.state(), onTicket: (_) {})),
      ),
    );
    expect(find.byKey(const ValueKey('assistant-typing')), findsOneWidget);
    await settle(tester);
    expect(find.byKey(const ValueKey('assistant-typing')), findsNothing);
    expect(sent(backend).single, {'conversation_id': null, 'text': ''});
    expect(find.text('Hello! What can I help you with?'), findsOneWidget);
    expect(find.text('Repaying'), findsOneWidget);
    expect(find.text('Money not received'), findsOneWidget);
    expect(find.byKey(const ValueKey('assistant-person')), findsOneWidget);
    expect(
      find.bySemanticsLabel('Assistant said: Hello! What can I help you with?'),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Repaying'), findsOneWidget);
    expect(find.bySemanticsLabel('Talk to a person'), findsOneWidget);
    await close(tester);
    semantics.dispose();
  });

  testWidgets('a typed message is sent in the conversation and answered', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final backend = assistant((_) => reply('Payouts arrive within minutes.'));
    final state = backend.state();
    await open(tester, state);
    expect(find.text('0/1000'), findsOneWidget);
    await say(tester, 'Where is my money?');
    expect(sent(backend).last, {
      'conversation_id': 'c-1',
      'text': 'Where is my money?',
    });
    expect(find.text('Where is my money?'), findsOneWidget);
    expect(find.text('Payouts arrive within minutes.'), findsOneWidget);
    expect(
      find.bySemanticsLabel('You said: Where is my money?'),
      findsOneWidget,
    );
    // The greeting's topics are answered, so they go away.
    expect(find.text('Repaying'), findsNothing);
    expect(state.assistantConversation, 'c-1');
    await close(tester);
    semantics.dispose();
  });

  testWidgets('choosing a topic sends its value as the next message', (
    tester,
  ) async {
    final backend = assistant((_) => reply('Tap Repay on Home.'));
    await open(tester, backend.state());
    await tapKey(tester, 'action-choose_topic-How do I repay?');
    expect(sent(backend).last, {
      'conversation_id': 'c-1',
      'text': 'How do I repay?',
    });
    expect(find.text('Repaying'), findsOneWidget); // now the borrower's bubble
    expect(find.text('Tap Repay on Home.'), findsOneWidget);
    await close(tester);
  });

  testWidgets('the input counts code points and stops at 1000', (tester) async {
    final backend = assistant((_) => reply('ok'));
    await open(tester, backend.state());
    final input = find.byKey(const ValueKey('assistant-input'));
    IconButton send() =>
        tester.widget(find.byKey(const ValueKey('assistant-send')));
    expect(send().onPressed, isNull);
    await tester.enterText(input, '😀😀');
    await tester.pump();
    expect(find.text('2/1000'), findsOneWidget);
    expect(send().onPressed, isNotNull);
    await tester.enterText(input, 'a' * 1001);
    await tester.pump();
    expect(find.text('1001/1000'), findsOneWidget);
    expect(send().onPressed, isNull);
    await tester.enterText(input, 'a' * 1000);
    await tester.pump();
    expect(send().onPressed, isNotNull);
    await close(tester);
  });

  testWidgets('the input is disabled while a message is being sent', (
    tester,
  ) async {
    final answer = Completer<void>();
    final api = CreditApi(
      baseUrl: 'https://api.example.test',
      client: MockClient((request) async {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        if (body['text'] == '') return http.Response(jsonEncode(greeting), 200);
        await answer.future;
        return http.Response(jsonEncode(reply('ok')), 200);
      }),
    )..token = 'test-session-token';
    phone(tester);
    await tester.pumpWidget(
      routed(
        probeRouter(
          AssistantChat(
            appState: AppState(api: api, push: const NoPushMessaging()),
            onTicket: (_) {},
          ),
        ),
      ),
    );
    await settle(tester);
    TextField field() =>
        tester.widget(find.byKey(const ValueKey('assistant-input')));
    expect(field().enabled, isTrue);
    await tester.enterText(find.byKey(const ValueKey('assistant-input')), 'Hi');
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('assistant-send')));
    await tester.pump();
    expect(field().enabled, isFalse);
    expect(find.byKey(const ValueKey('assistant-typing')), findsOneWidget);
    expect(
      tester
          .widget<IconButton>(find.byKey(const ValueKey('assistant-send')))
          .onPressed,
      isNull,
    );
    answer.complete();
    await settle(tester);
    expect(field().enabled, isTrue);
    expect(find.text('ok'), findsOneWidget);
    await close(tester);
  });

  testWidgets('sources show as chips and a known screen action navigates', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final backend = assistant(
      (_) => reply(
        'Your loans are under My loans.',
        sources: [
          {'slug': 'repaying', 'title': 'How to repay'},
        ],
        actions: [
          action('open_screen', 'My loans', '/loans'),
          action('open_screen', 'Somewhere odd', 'https://evil.example/x'),
          action('open_screen', 'Not ours', '/admin/secrets'),
        ],
      ),
    );
    await open(tester, backend.state());
    await say(tester, 'Where is my loan?');
    expect(find.text('From: How to repay'), findsOneWidget);
    expect(find.bySemanticsLabel('From: How to repay'), findsOneWidget);
    expect(find.text('Somewhere odd'), findsNothing);
    expect(find.text('Not ours'), findsNothing);
    await tapKey(tester, 'action-open_screen-/loans');
    expect(find.text('at /loans'), findsOneWidget);
    semantics.dispose();
  });

  test('only routes the app has count as known', () {
    expect(isKnownAppRoute('/loans'), isTrue);
    expect(isKnownAppRoute('/loans/loan-1/repay'), isTrue);
    expect(isKnownAppRoute('/dashboard/home'), isTrue);
    expect(isKnownAppRoute('/profile/payment-methods'), isTrue);
    expect(isKnownAppRoute('/loans/../auth/login'), isFalse);
    expect(isKnownAppRoute('/auth/login'), isFalse);
    expect(isKnownAppRoute('loans'), isFalse);
    expect(isKnownAppRoute('//evil.example'), isFalse);
    expect(isKnownAppRoute('/loans?x=1'), isFalse);
    expect(isKnownAppRoute(''), isFalse);
  });

  testWidgets('an open_ticket action runs the ticket flow', (tester) async {
    Map<String, dynamic>? ticketSent;
    final backend = assistant(
      (_) => reply(
        'Our team can look at this.',
        actions: [action('open_ticket', 'Open a request', 'repayment')],
        topic: 'repayment',
      ),
    );
    backend
      ..on('POST /v1/me/support/tickets', (request) {
        ticketSent = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(
          jsonEncode({'id': 't-1', 'reference': 'LW-ABC123'}),
          201,
        );
      })
      ..json('GET /v1/me/support/tickets/t-1', {
        'id': 't-1',
        'reference': 'LW-ABC123',
        'category': 'repayment',
        'subject': 'Repayment problem',
        'status': 'open',
        'created_at': '2026-11-12T09:00:00Z',
        'updated_at': '2026-11-12T09:05:00Z',
        'unread_count': 0,
        'messages': [],
      });
    await open(tester, backend.state());
    await say(tester, 'My payment is missing');
    await tapKey(tester, 'action-open_ticket-repayment');
    expect(find.textContaining('What happened?'), findsOneWidget);
    final before = sent(backend).length;
    await say(tester, 'I paid 5,000 today and it is not showing.');
    // The description goes to the ticket, not to the assistant.
    expect(sent(backend).length, before);
    expect(find.text('Is this correct?'), findsOneWidget);
    expect(ticketSent, isNull);
    await tester.tap(find.byKey(const ValueKey('assistant-confirm')));
    await tester.pump(const Duration(seconds: 4));
    await settle(tester);
    expect(ticketSent, {
      'category': 'repayment',
      'subject': 'Repayment problem',
      'message': 'I paid 5,000 today and it is not showing.',
    });
    expect(find.text('LendWise Support'), findsOneWidget);
    await close(tester);
  });

  testWidgets('Talk to a person is always there and opens the ticket flow', (
    tester,
  ) async {
    final backend = assistant((_) => reply('ok'));
    await open(tester, backend.state());
    await tapKey(tester, 'assistant-person');
    expect(find.textContaining('What happened?'), findsOneWidget);
    expect(find.byKey(const ValueKey('assistant-person')), findsOneWidget);
    await say(tester, 'I need help with my account.');
    expect(find.text('Is this correct?'), findsOneWidget);
    expect(find.byKey(const ValueKey('assistant-person')), findsOneWidget);
    // Cancelling goes back to the assistant.
    await tester.tap(find.byKey(const ValueKey('assistant-cancel')));
    await tester.pump(const Duration(seconds: 2));
    expect(find.byKey(const ValueKey('assistant-confirm')), findsNothing);
    await say(tester, 'Actually, a question');
    expect(sent(backend).last['text'], 'Actually, a question');
    await close(tester);
  });

  testWidgets('a handoff shows a card that opens the ticket thread', (
    tester,
  ) async {
    final backend = assistant(
      (_) => reply('I have asked a colleague to look.', ticket: 't-1'),
    );
    backend.json('GET /v1/me/support/tickets/t-1', {
      'id': 't-1',
      'reference': 'LW-ABC123',
      'category': 'repayment',
      'subject': 'Repayment not showing',
      'status': 'open',
      'created_at': '2026-11-12T09:00:00Z',
      'updated_at': '2026-11-12T09:05:00Z',
      'unread_count': 0,
      'messages': [],
    });
    await open(tester, backend.state());
    await say(tester, 'Someone took my money');
    expect(find.text("We've passed this to our team"), findsOneWidget);
    await tapKey(tester, 'assistant-handoff');
    await settle(tester);
    expect(backend.calls, contains('GET /v1/me/support/tickets/t-1'));
    expect(find.text('LendWise Support'), findsOneWidget);
    expect(find.text('Repayment not showing'), findsOneWidget);
    await close(tester);
  });

  testWidgets('rate limited: a plain message and a way to our team', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final backend = assistant(
      (_) => problem(429, 'assistant_rate_limited', 'Too many messages.'),
    );
    await open(tester, backend.state());
    await say(tester, 'Hello?');
    expect(find.textContaining('a lot of messages'), findsOneWidget);
    // What was typed is not lost.
    expect(
      tester
          .widget<TextField>(find.byKey(const ValueKey('assistant-input')))
          .controller!
          .text,
      'Hello?',
    );
    expect(find.bySemanticsLabel('Talk to our team'), findsOneWidget);
    await tapKey(tester, 'assistant-team');
    expect(find.textContaining('What happened?'), findsOneWidget);
    await close(tester);
    semantics.dispose();
  });

  testWidgets('offline when Help opens: still a way to our team', (
    tester,
  ) async {
    final backend = FakeBackend()
      ..json('GET /v1/me/support/tickets', {'items': []})
      ..on(_messages, (_) => throw http.ClientException('offline'));
    await open(tester, backend.state());
    expect(find.textContaining('Check your connection'), findsOneWidget);
    await tapKey(tester, 'assistant-team');
    expect(find.textContaining('What happened?'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a server error falls back to our team', (tester) async {
    final backend = assistant((_) => http.Response('{"detail":"boom"}', 503));
    await open(tester, backend.state());
    await say(tester, 'Hello?');
    expect(find.textContaining('boom'), findsNothing);
    expect(find.byKey(const ValueKey('assistant-team')), findsOneWidget);
    await close(tester);
  });

  testWidgets('a lost conversation starts a new one on the next message', (
    tester,
  ) async {
    var lost = true;
    final backend = assistant((body) {
      if (lost) {
        lost = false;
        return problem(404, 'conversation_not_found', 'No such conversation.');
      }
      return reply('Here again.', conversation: 'c-2');
    });
    final state = backend.state();
    await open(tester, state);
    await say(tester, 'Hello?');
    expect(find.byKey(const ValueKey('assistant-team')), findsOneWidget);
    expect(state.assistantConversation, isNull);
    await tester.tap(find.byKey(const ValueKey('assistant-send')));
    await tester.pump(const Duration(seconds: 2));
    expect(sent(backend).last, {'conversation_id': null, 'text': 'Hello?'});
    expect(find.text('Here again.'), findsOneWidget);
    expect(state.assistantConversation, 'c-2');
    await close(tester);
  });

  testWidgets('reopening Help restores the conversation', (tester) async {
    final backend = assistant((_) => reply('Payouts arrive within minutes.'));
    backend.json('GET /v1/me/assistant/conversations/c-1', {
      'conversation_id': 'c-1',
      'messages': [
        {
          'role': 'assistant',
          'text': 'Hello! What can I help you with?',
          'at': '2026-11-16T09:00:00Z',
          'sources': [],
          'actions': [action('choose_topic', 'Repaying', 'How do I repay?')],
        },
        {
          'role': 'borrower',
          'text': 'Where is my money?',
          'at': '2026-11-16T09:00:05Z',
          'sources': [],
          'actions': [],
        },
        {
          'role': 'assistant',
          'text': 'Payouts arrive within minutes.',
          'at': '2026-11-16T09:00:06Z',
          'sources': [
            {'slug': 'payouts', 'title': 'Getting your money'},
          ],
          'actions': [action('open_screen', 'My loans', '/loans')],
        },
      ],
    });
    final state = backend.state();
    await open(tester, state);
    await say(tester, 'Where is my money?');
    await close(tester);

    final posts = sent(backend).length;
    await open(tester, state);
    expect(backend.calls.last, 'GET /v1/me/assistant/conversations/c-1');
    expect(sent(backend).length, posts); // no second greeting
    expect(find.text('Where is my money?'), findsOneWidget);
    expect(find.text('Payouts arrive within minutes.'), findsOneWidget);
    expect(find.text('From: Getting your money'), findsOneWidget);
    // Only the latest reply keeps its buttons.
    expect(find.text('My loans'), findsOneWidget);
    expect(find.text('Repaying'), findsNothing);
    await close(tester);
  });

  testWidgets('a conversation that is gone on reopen starts afresh', (
    tester,
  ) async {
    final backend = assistant((_) => reply('unused'));
    backend.on(
      'GET /v1/me/assistant/conversations/old',
      (_) => problem(404, 'conversation_not_found', 'No such conversation.'),
    );
    final state = backend.state()..assistantConversation = 'old';
    await open(tester, state);
    expect(sent(backend).single, {'conversation_id': null, 'text': ''});
    expect(find.text('Hello! What can I help you with?'), findsOneWidget);
    expect(state.assistantConversation, 'c-1');
    await close(tester);
  });
}
