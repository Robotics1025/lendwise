/// What the Home screen shows. Each Figma frame H1–H9 is one value of this.
class HomeView {
  const HomeView({
    required this.heroLabel,
    required this.heroTitle,
    required this.heroBody,
    this.chip,
    this.chipLate = false,
    this.cta,
    this.titleIsAmount = false,
    required this.actions,
    this.activity = const [],
    this.emptyTitle = 'No activity yet',
    this.emptyBody = 'Verify your ID to start borrowing.',
    this.level,
    this.levelLimit,
    this.levelNote,
    this.totalLevels,
    this.firstStepBody = 'Your ID card and a few questions',
  });

  final String heroLabel;
  final String heroTitle;
  final String heroBody;
  final String? chip;
  final bool chipLate;
  final String? cta;
  final bool titleIsAmount;
  final List<QuickAction> actions;
  final List<ActivityItem> activity;
  final String emptyTitle;
  final String emptyBody;

  /// Shows the level card instead of "How LendWise works" when set.
  final int? level;
  final String? levelLimit;
  final String? levelNote;

  /// Total levels from the live policy (null uses the 6-level design default; 0 hides the count).
  final int? totalLevels;
  final String firstStepBody;

  HomeView copyWith({
    String? heroTitle,
    String? heroBody,
    String? chip,
    List<QuickAction>? actions,
    List<ActivityItem>? activity,
    int? level,
    String? levelLimit,
    String? levelNote,
    int? totalLevels,
  }) =>
      HomeView(
        heroLabel: heroLabel,
        heroTitle: heroTitle ?? this.heroTitle,
        heroBody: heroBody ?? this.heroBody,
        chip: chip ?? this.chip,
        chipLate: chipLate,
        cta: cta,
        titleIsAmount: titleIsAmount,
        actions: actions ?? this.actions,
        activity: activity ?? this.activity,
        emptyTitle: emptyTitle,
        emptyBody: emptyBody,
        level: level ?? this.level,
        levelLimit: levelLimit ?? this.levelLimit,
        levelNote: levelNote ?? this.levelNote,
        totalLevels: totalLevels ?? this.totalLevels,
        firstStepBody: firstStepBody,
      );
}

class QuickAction {
  const QuickAction(this.sub, {this.live = false});
  final String sub;
  final bool live;
}

enum ActivityKind { id, repaid, received, request, onWay, paid, loanReceived }

class ActivityItem {
  const ActivityItem(
    this.kind,
    this.title,
    this.detail, {
    this.amount,
    this.amountPurple = true,
  });
  final ActivityKind kind;
  final String title;
  final String detail;
  final String? amount;
  final bool amountPurple;
}

/// Frames H1–H9, with the text from the Figma file.
abstract final class HomeStates {
  static const _invite = QuickAction('Share code', live: true);

  static const verifyId = HomeView(
    heroLabel: 'Get started',
    heroTitle: 'Verify your ID',
    heroBody: 'Your National ID and a few questions.',
    cta: 'Verify my ID',
    actions: [
      QuickAction('After ID check'),
      QuickAction('No loan yet'),
      QuickAction('Start: Level 1'),
      _invite,
    ],
  );

  static const idChecking = HomeView(
    heroLabel: 'Your ID',
    chip: 'Checking',
    heroTitle: 'We are checking it',
    heroBody: 'We’ll let you know when the check is done.',
    cta: 'View status',
    actions: [
      QuickAction('After ID check'),
      QuickAction('No loan yet'),
      QuickAction('Start: Level 1'),
      _invite,
    ],
    emptyTitle: 'Nothing yet',
    emptyBody: 'You can borrow once your ID is confirmed.',
    firstStepBody: 'Photos, a selfie and a few questions',
  );

  static const ready = HomeView(
    heroLabel: 'Available to borrow',
    chip: 'Level 3',
    heroTitle: 'UGX 400,000',
    titleIsAmount: true,
    heroBody: 'Paid to your mobile money · repay any amount, any time',
    cta: 'Get money',
    actions: [
      QuickAction('Up to 400,000', live: true),
      QuickAction('No loan yet'),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(ActivityKind.id, 'ID confirmed', '12 Nov'),
      ActivityItem(
        ActivityKind.repaid,
        'Loan repaid',
        '2 Nov · LN-2026-0201',
        amount: 'UGX 210,167',
      ),
      ActivityItem(
        ActivityKind.received,
        'Money received',
        '2 Sep · MTN 0772 123 456',
        amount: '+ UGX 200,000',
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Repay your next loan on time to reach Level 4 and borrow up to UGX 700,000.',
  );

  static const requestChecking = HomeView(
    heroLabel: 'Your request',
    chip: 'Checking',
    heroTitle: 'UGX 300,000',
    titleIsAmount: true,
    heroBody: 'We’ll notify you when there’s a decision.',
    cta: 'View status',
    actions: [
      QuickAction('Request open'),
      QuickAction('No loan yet'),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.request,
        'Request sent',
        'Today 09:42',
        amount: 'UGX 300,000',
        amountPurple: false,
      ),
      ActivityItem(
        ActivityKind.repaid,
        'Loan repaid',
        '2 Nov · LN-2026-0201',
        amount: 'UGX 210,167',
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Repay this loan on time to reach Level 4.',
  );

  static const offerReady = HomeView(
    heroLabel: 'Your offer is ready',
    chip: 'Approved',
    heroTitle: 'UGX 300,000',
    titleIsAmount: true,
    heroBody: 'Accept before 18 Nov, 09:44',
    cta: 'Review offer',
    actions: [
      QuickAction('Offer waiting'),
      QuickAction('No loan yet'),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.request,
        'Request sent',
        'Today 09:42',
        amount: 'UGX 300,000',
        amountPurple: false,
      ),
      ActivityItem(
        ActivityKind.repaid,
        'Loan repaid',
        '2 Nov · LN-2026-0201',
        amount: 'UGX 210,167',
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Repay this loan on time to reach Level 4.',
  );

  static const moneyOnWay = HomeView(
    heroLabel: 'Money on the way',
    chip: 'Sending',
    heroTitle: 'UGX 300,000',
    titleIsAmount: true,
    heroBody: 'To MTN 0772 123 456 · we will tell you when it lands',
    cta: 'View loan',
    actions: [
      QuickAction('Loan open'),
      QuickAction('Not yet due', live: true),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.onWay,
        'Money on its way',
        'Today 10:02 · MTN',
        amount: 'UGX 300,000',
        amountPurple: false,
      ),
      ActivityItem(
        ActivityKind.request,
        'Request sent',
        'Today 09:42',
        amount: 'UGX 300,000',
        amountPurple: false,
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Repay this loan on time to reach Level 4.',
  );

  static const loanActive = HomeView(
    heroLabel: 'Left to repay',
    chip: 'Due 31 Jan',
    heroTitle: 'UGX 218,750',
    titleIsAmount: true,
    heroBody: 'Repaid UGX 100,000 of 318,750',
    cta: 'Repay now',
    actions: [
      QuickAction('After repaying'),
      QuickAction('Due 31 Jan', live: true),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.paid,
        'You paid',
        '16 Dec · MTN',
        amount: '− UGX 100,000',
        amountPurple: false,
      ),
      ActivityItem(
        ActivityKind.loanReceived,
        'Loan received',
        '17 Nov · MTN',
        amount: '+ UGX 300,000',
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Repay by 31 Jan to reach Level 4 and borrow up to UGX 700,000.',
  );

  static const paymentLate = HomeView(
    heroLabel: 'Payment is late',
    chip: '3 days late',
    chipLate: true,
    heroTitle: 'UGX 218,750',
    titleIsAmount: true,
    heroBody: 'Due 31 Jan. Pay what you can to keep your level.',
    cta: 'Pay now',
    actions: [
      QuickAction('After repaying'),
      QuickAction('3 days late', live: true),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.paid,
        'You paid',
        '16 Dec · MTN',
        amount: '− UGX 100,000',
        amountPurple: false,
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote:
        'Pay now to keep Level 3. After 30 days late you go back to Level 1.',
  );

  static const notSent = HomeView(
    heroLabel: 'My loan was not sent',
    chip: 'Not sent',
    chipLate: true,
    heroTitle: 'UGX 300,000',
    titleIsAmount: true,
    heroBody: 'Your payout could not be sent. Nothing is owed yet.',
    cta: 'Next steps',
    actions: [
      QuickAction('Request again', live: true),
      QuickAction('Nothing due'),
      QuickAction('Level 3', live: true),
      _invite,
    ],
    activity: [
      ActivityItem(
        ActivityKind.request,
        'Request sent',
        'Today 09:42',
        amount: 'UGX 300,000',
        amountPurple: false,
      ),
    ],
    level: 3,
    levelLimit: 'UGX 400,000',
    levelNote: 'Your level stays the same while we fix the payout.',
  );

  static const all = [
    verifyId,
    idChecking,
    ready,
    requestChecking,
    offerReady,
    moneyOnWay,
    loanActive,
    paymentLate,
    notSent,
  ];
}
