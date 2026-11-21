import 'package:flutter/foundation.dart';

import '../screens/home/home_model.dart';

/// The signed-in borrower as the app knows them.
class Session extends ChangeNotifier {
  String phone = '';
  String fullName = '';
  HomeView home = HomeStates.verifyId;

  String get firstName => fullName.split(' ').first;

  void update({String? phone, String? fullName, HomeView? home}) {
    this.phone = phone ?? this.phone;
    this.fullName = fullName ?? this.fullName;
    this.home = home ?? this.home;
    notifyListeners();
  }
}
