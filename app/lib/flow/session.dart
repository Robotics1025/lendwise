import 'package:flutter/widgets.dart';

import '../screens/borrow/offer_screens.dart';
import '../screens/home/home_model.dart';
import '../screens/ai/ask_screens.dart';
import 'push.dart';
import '../screens/borrow/borrow_status_screens.dart';
import '../screens/loans/loans_screens.dart';
import '../screens/notifications/notifications_screen.dart';

/// A newly unlocked borrowing level waiting to be celebrated on Home.
class LevelUpEvent {
  const LevelUpEvent({
    required this.levelBefore,
    required this.levelAfter,
    required this.limitAfter,
    required this.totalLevels,
  });

  final int levelBefore;
  final int levelAfter;
  final int limitAfter;
  final int totalLevels;
}

/// The signed-in borrower as the app knows them.
class Session extends ChangeNotifier {
  String phone = '';
  String fullName = '';

  /// The borrower's profile photo, when they have one.
  ImageProvider? avatar;
  HomeView home = HomeStates.verifyId;

  /// The API's identity status: not_started, in_progress, pending, verified, rejected.
  String identityStatus = 'not_started';
  DateTime? identitySubmittedAt;
  DateTime? identityDecidedAt;

  /// Why the ID check failed, in the borrower's words.
  String? identityRejection;

  bool fingerprint = false;

  /// In-app notifications, newest first.
  List<Notice> notices = [];

  /// Ask LendWise: request account details each time, or general help only.
  bool aiAskEachTime = true;

  /// Reference of the loan request waiting for a decision.
  String? requestRef;

  /// Loan requests, newest first.
  List<ApplicationRow> applications = [];

  /// Changes the status of the newest application.
  void setLatestApplication(ApplicationStatus status, {String? reason}) {
    if (applications.isEmpty) return;
    applications[0] = applications[0].copyWith(status, decided: DateTime.now(), reason: reason);
  }

  /// Saved Ask LendWise chats, newest first.
  List<AiChat> aiChats = [];
  String referralCode = '';
  int level = 1;

  /// The borrowing limit now, and the limit of each level (index 0 is Level 1).
  int limit = 0;
  List<int> levelLimits = const [];

  /// Pending level-up celebration to show once the borrower lands on Home.
  LevelUpEvent? pendingLevelUp;

  LevelUpEvent? takePendingLevelUp() {
    final event = pendingLevelUp;
    pendingLevelUp = null;
    return event;
  }

  /// The API's sentence on how to reach the next level.
  String? howToIncrease;

  /// What happened on the account, newest first (Home "Recent activity").
  List<ActivityItem> activity = const [];

  /// Whether the session has been filled from the API (false: test data).
  bool live = false;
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
      if (!l.isClosed && l.stage != LoanStage.notSent) return l;
    }
    for (final l in loans) {
      if (!l.isClosed) return l;
    }
    return null;
  }

  /// The open loan, only once its money has landed.
  Loan? get repayableLoan {
    final l = activeLoan;
    return l != null && l.repayable ? l : null;
  }

  String get firstName => fullName.split(' ').first;

  /// Sends phone notifications for events.
  Push push = NoPush();

  /// Adds an unread in-app notification and a phone notification.
  void notify(NoticeKind kind, String title, String body, {String? route}) {
    push.show(kind, route: route);
    notices.insert(
      0,
      Notice(kind: kind, title: title, body: body, at: DateTime.now(), unread: true, route: route),
    );
    notifyListeners();
  }

  /// Tells screens the notification list changed (read state, server sync).
  void noticesChanged() => notifyListeners();

  int get unreadNotices => notices.where((n) => n.unread).length;

  void signOut() {
    notices = [];
    applications = [];
    aiChats = [];
    phone = '';
    fullName = '';
    referralCode = '';
    home = HomeStates.verifyId;
    loans = const [];
    offer = null;
    level = 1;
    limit = 0;
    levelLimits = const [];
    howToIncrease = null;
    pendingLevelUp = null;
    live = false;
    notifyListeners();
  }

  void update({String? phone, String? fullName, String? referralCode, HomeView? home}) {
    if (phone != null) {
      this.phone = phone;
    }
    if (referralCode != null) {
      this.referralCode = referralCode;
    }
    this.fullName = fullName ?? this.fullName;
    this.home = home ?? this.home;
    notifyListeners();
  }
}
