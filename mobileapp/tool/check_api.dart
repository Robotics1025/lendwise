import 'dart:io';

import 'package:lendwise_mobile/data/credit_api.dart';

Future<void> main(List<String> arguments) async {
  if (arguments.length != 1) {
    throw ArgumentError('Usage: dart run tool/check_api.dart https://your-api');
  }
  final api = CreditApi(baseUrl: arguments.single);
  try {
    await api.request('GET', '/healthz');
    final products =
        await api.request('GET', '/v1/loan-products/published') as List;
    if (products.isEmpty) throw StateError('No published products available.');
    final product = products.first as Map<String, dynamic>;
    final quote = await api.request(
      'POST',
      '/v1/loan-quotes',
      body: {
        'product_id': product['product_id'],
        'product_version': product['version'],
        'amount': product['min_amount'],
        'term': (product['allowed_terms'] as List).first,
        'term_unit': product['term_unit'],
      },
    ) as Map<String, dynamic>;
    if (quote['total_repayable'] is! String ||
        quote['principal'] != product['min_amount']) {
      throw StateError('Unexpected quote money contract.');
    }
    stdout.writeln(
      'PASS: health, published products and server quote (${product['product_id']}).',
    );
  } finally {
    api.close();
  }
}
