import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lendwise_mobile/design/lw_theme.dart';
import 'package:lendwise_mobile/design/lw_widgets.dart';
import 'package:lendwise_mobile/screens/verify/payout_address_screens.dart';

void main() {
  testWidgets('AirtelLogo renders official SVG asset', (t) async {
    await t.pumpWidget(
      MaterialApp(
        theme: lwTheme(Brightness.light),
        home: const Scaffold(body: Center(child: AirtelLogo())),
      ),
    );
    final svg = t.widget<SvgPicture>(find.byType(SvgPicture));
    final loader = svg.bytesLoader as SvgAssetLoader;
    expect(loader.assetName, 'assets/networks/airtel.svg');
  });

  testWidgets('NetworkLogo maps Airtel names and 70/74/75 prefixes to SVG', (t) async {
    expect(NetworkLogo.assetFor('Airtel'), 'assets/networks/airtel.svg');
    expect(NetworkLogo.assetFor('+256701648706'), 'assets/networks/airtel.svg');
    expect(NetworkLogo.assetFor('+256741000000'), 'assets/networks/airtel.svg');
    expect(NetworkLogo.assetFor('0751000000'), 'assets/networks/airtel.svg');
    expect(NetworkLogo.assetFor('MTN'), 'assets/networks/mtn.png');

    await t.pumpWidget(
      MaterialApp(
        theme: lwTheme(Brightness.light),
        home: const Scaffold(body: Center(child: NetworkLogo('Airtel', size: 30))),
      ),
    );
    final svg = t.widget<SvgPicture>(find.byType(SvgPicture));
    final loader = svg.bytesLoader as SvgAssetLoader;
    expect(loader.assetName, 'assets/networks/airtel.svg');
  });

  testWidgets('PayoutNumberScreen shows AirtelLogo for Airtel numbers', (t) async {
    await t.pumpWidget(
      MaterialApp(
        theme: lwTheme(Brightness.light),
        home: PayoutNumberScreen(
          phone: '+256701648706',
          fullName: 'Specimen Testuser',
          onBack: () {},
          onContinue: () {},
        ),
      ),
    );
    await t.pumpAndSettle();
    expect(find.byType(AirtelLogo), findsOneWidget);
    expect(find.text('airtel'), findsNothing);
  });
}
