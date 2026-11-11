import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:lendwise_mobile/features/support/support_screens.dart';

import 'support/fake_backend.dart';

Map<String, dynamic> ticket({
  String status = 'answered',
  int unread = 1,
  List<Map<String, dynamic>> messages = const [],
}) => {
  'id': 't-1',
  'reference': 'LW-ABC123',
  'category': 'repayment',
  'subject': 'Repayment not showing',
  'status': status,
  'created_at': '2026-11-12T09:00:00Z',
  'updated_at': '2026-11-12T09:05:00Z',
  'last_message': {
    'author': 'staff',
    'body': 'We are checking it now.',
    'created_at': '2026-11-12T09:05:00Z',
  },
  'unread_count': unread,
  'messages': messages,
};

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  void phone(WidgetTester tester) {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
  }

  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  }

  testWidgets('Help lists conversations with unread replies', (tester) async {
    phone(tester);
    final backend = FakeBackend()
      ..json('GET /v1/me/support/tickets', {
        'items': [ticket()],
      });
    await tester.pumpWidget(
      routed(
        probeRouter(Scaffold(body: SupportTab(appState: backend.state()))),
      ),
    );
    await settle(tester);
    expect(find.text('Start a chat'), findsOneWidget);
    expect(find.text('Repayment not showing'), findsOneWidget);
    expect(find.text('We are checking it now.'), findsOneWidget);
    await tester.tap(find.text('Repayment not showing'));
    await settle(tester);
    expect(find.text('at /support/tickets/t-1'), findsOneWidget);
  });

  testWidgets('a new request needs a topic, then opens its chat', (
    tester,
  ) async {
    phone(tester);
    Map<String, dynamic>? sent;
    final backend = FakeBackend()
      ..on('POST /v1/me/support/tickets', (http.Request request) {
        sent = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(jsonEncode(ticket(status: 'open')), 201);
      });
    await tester.pumpWidget(
      routed(probeRouter(NewTicketScreen(appState: backend.state()))),
    );
    await settle(tester);
    await tester.tap(find.text('Send'));
    await settle(tester);
    expect(find.text('Choose what your question is about.'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('category-repayment')));
    await tester.enterText(
      find.byKey(const ValueKey('ticket-subject')),
      'Repayment not showing',
    );
    await tester.enterText(
      find.byKey(const ValueKey('ticket-message')),
      'I paid 5,000 today.',
    );
    await tester.tap(find.text('Send'));
    await settle(tester);
    expect(sent, {
      'category': 'repayment',
      'subject': 'Repayment not showing',
      'message': 'I paid 5,000 today.',
    });
    expect(find.text('at /support/tickets/t-1'), findsOneWidget);
  });

  testWidgets('chat shows both sides and sends a message', (tester) async {
    phone(tester);
    final messages = <Map<String, dynamic>>[
      {
        'id': 'm1',
        'author': 'borrower',
        'author_name': null,
        'body': 'I paid 5,000 today.',
        'created_at': '2026-11-12T09:00:00Z',
      },
      {
        'id': 'm2',
        'author': 'staff',
        'author_name': 'Grace',
        'body': 'We are checking it now.',
        'created_at': '2026-11-12T09:05:00Z',
      },
    ];
    final backend = FakeBackend()
      ..on(
        'GET /v1/me/support/tickets/t-1',
        (_) => ticket(messages: [...messages]),
      )
      ..on('POST /v1/me/support/tickets/t-1/messages', (request) {
        messages.add({
          'id': 'm3',
          'author': 'borrower',
          'author_name': null,
          'body': (jsonDecode(request.body) as Map)['body'],
          'created_at': '2026-11-12T09:06:00Z',
        });
        return http.Response(jsonEncode(messages.last), 201);
      });
    await tester.pumpWidget(
      routed(
        probeRouter(
          TicketChatScreen(appState: backend.state(), ticketId: 't-1'),
        ),
      ),
    );
    await settle(tester);
    expect(find.text('Grace'), findsOneWidget);
    expect(find.text('We are checking it now.'), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('chat-input')), 'Thanks');
    await tester.tap(find.byKey(const ValueKey('chat-send')));
    await settle(tester);
    expect(find.text('Thanks'), findsOneWidget);
    await close(tester);
  });
}
