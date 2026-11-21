import 'package:flutter/foundation.dart';

import '../screens/borrow/offer_screens.dart';
import '../screens/home/home_model.dart';
import '../screens/loans/loans_screens.dart';
import '../screens/notifications/notifications_screen.dart';

/// The signed-in borrower as the app knows them.
class Session extends ChangeNotifier {
  String phone = '';
  String fullName = '';
  HomeView home = HomeStates.verifyId;

  bool fingerprint = false;

  /// In-app notifications, newest first.
  List<Notice> notices = [];
  String referralCode = '';
  int level = 1;
  bool idConfirmed = false;
  String email = '';
  String dateOfBirth = '';
  String nin = '';
  String addressSummary = '';

  /// SC1 is shown once, before the first loan request.
  bool scamTipsSeen = false;

  /// The approved offer, when there is one.
  LoanOffer? offer;

  /// Every loan, newest first.
  List<Loan> loans = const [];

  Loan? get activeLoan {
    for (final l in loans) {
      if (!l.paid) return l;
    }
    return null;
  }

  String get firstName => fullName.split(' ').first;

  void signOut() {
    phone = '';
    fullName = '';
    home = HomeStates.verifyId;
    loans = const [];
    offer = null;
    notifyListeners();
  }

  void update({String? phone, String? fullName, HomeView? home}) {
    this.phone = phone ?? this.phone;
    this.fullName = fullName ?? this.fullName;
    this.home = home ?? this.home;
    notifyListeners();
  }
}
