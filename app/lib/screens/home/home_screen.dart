import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../design/lw_colors.dart';
import '../../design/lw_text.dart';
import '../../design/lw_widgets.dart';
import '../../design/lw_dark.dart';
import 'floating_nav.dart';
import 'home_model.dart';

/// H1 "Home · verify ID first".
///
/// Entrance motion follows the Figma timeline (2 s cohort): the hero card
/// rises 20 px and fades in over the first 400 ms, its title reveals letter
/// by letter, quick actions follow at 80 ms with each circle springing from
/// 50 %, then the activity title and card at 160 ms and 240 ms.
class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    this.view = HomeStates.verifyId,
    this.name = '',
    this.avatar,
    this.onCta,
    this.onSeeAll,
    this.onLevel,
    this.onBell,
    this.onQuick,
    this.unread = 0,
    this.verified = false,
  });

  /// Unread notifications, shown as a red count on the bell.
  final int unread;

  /// True when the borrower's identity is verified (renders golden avatar ring).
  final bool verified;

  final HomeView view;
  final String name;
  final ImageProvider? avatar;
  final VoidCallback? onCta;
  final VoidCallback? onSeeAll;
  final VoidCallback? onLevel;
  final VoidCallback? onBell;

  /// 0 borrow, 1 repay, 2 my level, 3 invite.
  final ValueChanged<int>? onQuick;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen>
    with SingleTickerProviderStateMixin {
  late final _t = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2000),
  )..forward();

  @override
  void dispose() {
    _t.dispose();
    super.dispose();
  }

  /// 0→1 between [from] and [to] (fractions of the 2 s timeline).
  Animation<double> _seg(
    double from,
    double to, [
    Curve curve = Curves.easeOut,
  ]) => CurvedAnimation(
    parent: _t,
    curve: Interval(from, to, curve: curve),
  );

  Widget _rise(Widget child, double from, double to) {
    final a = _seg(from, to);
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(
          offset: Offset(0, 20 * (1 - a.value)),
          child: c,
        ),
      ),
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final dark = context.isDark;
    final top = MediaQuery.paddingOf(context).top;
    final textScale = MediaQuery.textScalerOf(context).scale(1.0);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: c.page,
        extendBody: true,
        bottomNavigationBar: const FloatingNav(current: NavTab.home),
        body: CustomScrollView(
          slivers: [
            SliverPersistentHeader(
              pinned: true,
              delegate: _Header(
                top: top,
                textScale: textScale,
                child: _Greeting(
                  name: widget.name,
                  avatar: widget.avatar,
                  onBell: widget.onBell,
                  unread: widget.unread,
                  verified: widget.verified,
                ),
                color: c.page,
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 9, 20, 0),
              sliver: SliverList.list(
                children: [
                  _rise(
                    _HeroCard(
                      view: widget.view,
                      onCta: widget.onCta,
                      title: _t,
                    ),
                    0,
                    0.2,
                  ),
                  const SizedBox(height: 18),
                  _rise(
                    _QuickActions(t: _t, actions: widget.view.actions, onTap: widget.onQuick),
                    0.04,
                    0.24,
                  ),
                  const SizedBox(height: 20),
                  _Activity(
                    view: widget.view,
                    onSeeAll: widget.onSeeAll,
                    title: (w) => _rise(w, 0.08, 0.28),
                    body: (w) => _rise(w, 0.12, 0.32),
                  ),
                  const SizedBox(height: 14),
                  if (widget.view.level != null)
                    _LevelCard(view: widget.view, onTap: widget.onLevel)
                  else
                    _HowItWorks(firstStepBody: widget.view.firstStepBody),
                  SizedBox(
                    height: 100 + MediaQuery.paddingOf(context).bottom + 20,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Header extends SliverPersistentHeaderDelegate {
  _Header({
    required this.top,
    required this.child,
    required this.color,
    this.textScale = 1.0,
  });

  final double top;
  final Widget child;
  final Color color;
  final double textScale;

  double get _height => top + (textScale > 1.2 ? 91 + (textScale - 1.2) * 76 : 91);

  @override
  double get minExtent => _height;
  @override
  double get maxExtent => _height;

  @override
  Widget build(BuildContext context, double shrink, bool overlaps) => Container(
    color: color,
    padding: EdgeInsets.fromLTRB(20, top, 20, 0),
    alignment: Alignment.topLeft,
    child: child,
  );

  @override
  bool shouldRebuild(_Header old) =>
      old.top != top ||
      old.child != child ||
      old.color != color ||
      old.textScale != textScale;
}

class _Greeting extends StatelessWidget {
  const _Greeting({
    required this.name,
    required this.avatar,
    this.onBell,
    this.unread = 0,
    this.verified = false,
  });

  final int unread;
  final bool verified;

  final VoidCallback? onBell;

  final String name;
  final ImageProvider? avatar;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: verified
                ? LwPersonAvatar(image: avatar, name: name, size: 38, verified: true)
                : CircleAvatar(
                    radius: 19,
                    backgroundColor: c.lavender,
                    backgroundImage: avatar,
                    child: avatar == null
                        ? LwSvg('nav_account', width: 20, height: 20, color: c.inkPurple)
                        : null,
                  ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name.isEmpty ? 'Welcome' : name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: lwText(
                    26,
                    weight: FontWeight.w700,
                    color: c.ink,
                    height: 1.3,
                  ),
                ),
                Text(
                  name.isEmpty ? 'to LendWise' : 'Welcome back',
                  style: lwText(13, color: c.inkSoft, height: 1.3),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Semantics(
              button: true,
              label: 'Notifications',
              child: LwPressable(
                onTap: onBell,
                child: Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: c.surface,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.center,
                    children: [
                      LwSvg(
                        'icon_bell',
                        width: 21,
                        height: 21,
                        color: c.ink,
                      ),
                      if (unread > 0)
                        Positioned(
                          top: -9,
                          right: -11,
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 18),
                            height: 18,
                            padding: const EdgeInsets.symmetric(horizontal: 5),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: const Color(0xFFE5484D),
                              borderRadius: BorderRadius.circular(9),
                              border: Border.all(color: c.surface, width: 2),
                            ),
                            child: Text(
                              unread > 9 ? '9+' : '$unread',
                              style: lwText(10, weight: FontWeight.w700, color: Colors.white, height: 1),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Bottom-right notch width on the purple hero card for [cta].
@visibleForTesting
double heroCutoutWidthFor(String? cta, {TextScaler textScaler = TextScaler.noScaling}) {
  const base = 171.0;
  if (cta == null || cta.isEmpty) return base;
  final tp = TextPainter(
    text: TextSpan(
      text: cta,
      style: lwText(16, weight: FontWeight.w700, height: 1.3),
    ),
    textDirection: TextDirection.ltr,
    textScaler: textScaler,
    maxLines: 1,
  )..layout();
  final pillWidth = (tp.width + 36 + 8 + 18).clamp(151.0, double.infinity);
  final needed = pillWidth + 14;
  return needed > base ? needed : base;
}

/// Gold strip with the LendWise symbol, the purple card with the curved
/// cutout, and the black action pill sitting in the cutout.
class _HeroCard extends StatelessWidget {
  const _HeroCard({
    required this.view,
    required this.onCta,
    required this.title,
  });

  final HomeView view;
  final VoidCallback? onCta;
  final Animation<double> title;

  @override
  Widget build(BuildContext context) {
    const purpleInk = Color(0xFFF7EAFE);
    final cutoutWidth = heroCutoutWidthFor(
      view.cta,
      textScaler: MediaQuery.textScalerOf(context),
    );
    return SizedBox(
      height: 228,
      child: Stack(
        children: [
          Container(
            height: 76,
            decoration: BoxDecoration(
              color: LwColors.yellow,
              borderRadius: BorderRadius.circular(22),
            ),
          ),
          const Positioned(
            left: 22,
            top: 11,
            child: LwSvg('card_symbol', width: 17, height: 17),
          ),
          Positioned(
            top: 38,
            left: 0,
            right: 0,
            height: 190,
            child: Stack(
              children: [
                Positioned.fill(
                  child: CustomPaint(painter: _HeroShape(cutoutWidth: cutoutWidth)),
                ),
                Positioned(
                  left: 22,
                  top: 18,
                  right: view.chip == null ? 22 : 110,
                  child: Text(
                    view.heroLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: lwText(
                      14,
                      weight: FontWeight.w500,
                      color: purpleInk,
                      height: 1.3,
                    ),
                  ),
                ),
                if (view.chip != null)
                  Positioned(
                    right: 22,
                    top: 16,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: view.chipLate
                            ? context.c(0xFFE1E6)
                            : context.c(0xEEDBFA),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        view.chip!,
                        style: lwText(
                          12,
                          weight: FontWeight.w700,
                          color: view.chipLate
                              ? context.c(0x861A38)
                              : context.c(0x442055),
                          height: 1.3,
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  left: 22,
                  right: 22,
                  top: 42,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: _LetterReveal(
                      text: view.heroTitle,
                      t: title,
                      style: lwText(
                        view.titleIsAmount ? 36 : 30,
                        weight: FontWeight.w700,
                        color: Colors.white,
                        height: 1.3,
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 22,
                  right: 22,
                  top: 94,
                  child: Text(
                    view.heroBody,
                    style: lwText(13, color: purpleInk, height: 1.3),
                  ),
                ),
                if (view.cta != null)
                  Positioned(
                    right: 2,
                    bottom: 1,
                    child: LwPressable(
                      onTap: onCta,
                      child: Container(
                        height: 44,
                        constraints: const BoxConstraints(minWidth: 151),
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        decoration: BoxDecoration(
                          color: const Color(0xFF18151C),
                          borderRadius: BorderRadius.circular(22),
                        ),
                        child: Builder(
                          builder: (context) => LwBusy.of(context)
                              ? const Center(child: LwDots(color: Colors.white))
                              : Row(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              view.cta!,
                              style: lwText(
                                16,
                                weight: FontWeight.w700,
                                color: Colors.white,
                                height: 1.3,
                              ),
                            ),
                            const SizedBox(width: 8),
                            const LwSvg(
                              'icon_chevron_white',
                              width: 18,
                              height: 18,
                            ),
                          ],
                        ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Figma text animation: per character, left to right, 18 px rise, fade and
/// 6 px blur, 102 ms per letter with a 41 ms stagger, ease-out cubic.
class _LetterReveal extends StatelessWidget {
  const _LetterReveal({
    required this.text,
    required this.t,
    required this.style,
  });

  final String text;
  final Animation<double> t;
  final TextStyle style;

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: t,
    builder: (context, _) {
      final ms = t.value * 2000;
      var index = 0;
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final ch in text.characters)
            if (ch == ' ')
              Text(' ', style: style)
            else
              Builder(
                builder: (_) {
                  final start = 40.74 * index++;
                  final p = const Cubic(
                    0,
                    0,
                    0.58,
                    1,
                  ).transform(((ms - start) / 101.85).clamp(0.0, 1.0));
                  if (p >= 1) return Text(ch, style: style);
                  return Opacity(
                    opacity: p,
                    child: Transform.translate(
                      offset: Offset(0, 18 * (1 - p)),
                      child: ImageFiltered(
                        imageFilter: ImageFilter.blur(
                          sigmaX: 3 * (1 - p),
                          sigmaY: 3 * (1 - p),
                        ),
                        child: Text(ch, style: style),
                      ),
                    ),
                  );
                },
              ),
        ],
      );
    },
  );
}

class _QuickActions extends StatelessWidget {
  const _QuickActions({required this.t, required this.actions, this.onTap});

  final ValueChanged<int>? onTap;

  final Animation<double> t;
  final List<QuickAction> actions;

  static const _icons = ['qa_borrow', 'qa_repay', 'qa_level', 'qa_invite'];
  static const _labels = ['Borrow', 'Repay', 'My level', 'Invite'];
  static const _starts = [0.15, 0.19, 0.23, 0.27];

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    Widget action(int i) {
      final a = actions[i];
      final start = _starts[i];
      final pop = CurvedAnimation(
        parent: t,
        curve: Interval(start, start + 0.25, curve: Curves.elasticOut),
      );
      final fade = CurvedAnimation(
        parent: t,
        curve: Interval(start, start + 0.075, curve: Curves.easeOut),
      );
      return Semantics(
        button: a.live,
        label: _labels[i],
        child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: a.live && onTap != null ? () => onTap!(i) : null,
        child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AnimatedBuilder(
            animation: t,
            builder: (_, child) => Opacity(
              opacity: fade.value,
              child: Transform.scale(
                scale: 0.5 + 0.5 * pop.value,
                child: child,
              ),
            ),
            child: Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: a.live ? context.c(0xEEEAF0) : context.c(0xF2F0F2),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: LwSvg(
                _icons[i],
                width: 24,
                height: 24,
                color: a.live ? context.c(0x221B28) : context.c(0x807A83),
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            _labels[i],
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: lwText(
              13,
              weight: FontWeight.w600,
              color: a.live ? context.c(0x221B28) : context.c(0x6B6470),
              height: 1.3,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            a.sub,
            textAlign: TextAlign.center,
            // Each shortcut gets a quarter of the row; its hint wraps instead of
            // running into the next one on small phones.
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: lwText(
              11.5,
              weight: FontWeight.w500,
              color: c.inkSoft,
              height: 1.3,
            ),
          ),
        ],
      ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(22),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < 4; i++)
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2),
                child: action(i),
              ),
            ),
        ],
      ),
    );
  }
}

class _Activity extends StatelessWidget {
  const _Activity({
    required this.view,
    required this.onSeeAll,
    required this.title,
    required this.body,
  });

  final HomeView view;
  final VoidCallback? onSeeAll;
  final Widget Function(Widget) title;
  final Widget Function(Widget) body;

  static const _icon = {
    ActivityKind.id: 'act_id',
    ActivityKind.repaid: 'act_check',
    ActivityKind.received: 'act_received',
    ActivityKind.request: 'act_request',
    ActivityKind.onWay: 'act_onway',
    ActivityKind.paid: 'act_paid',
    ActivityKind.loanReceived: 'act_loan_received',
  };

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final items = view.activity;
    Widget row(ActivityItem a, bool last) {
      final (Color bg, Color? tint) = switch (a.kind) {
        ActivityKind.request => (const Color(0x24F59E0B), null),
        ActivityKind.onWay => (const Color(0x1F2563EB), null),
        _ => (context.c(0xE6F3EB), context.c(0x642586)),
      };
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: BoxDecoration(
          border: last
              ? null
              : Border(bottom: BorderSide(color: context.c(0xECEFED))),
        ),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: LwSvg(_icon[a.kind]!, width: 19, height: 19, color: tint),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    a.title,
                    style: lwText(
                      15,
                      weight: FontWeight.w600,
                      color: c.ink,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    a.detail,
                    style: lwText(12, color: c.inkSoft, height: 1.3),
                  ),
                ],
              ),
            ),
            if (a.amount != null) ...[
              const SizedBox(width: 8),
              Text(
                a.amount!,
                style: lwText(
                  15,
                  weight: FontWeight.w700,
                  color: a.amountPurple && !context.isDark
                      ? const Color(0xFF642586)
                      : c.ink,
                  height: 1.3,
                ),
              ),
            ],
          ],
        ),
      );
    }

    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          title(
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Recent activity',
                      style: lwText(
                        18,
                        weight: FontWeight.w700,
                        color: c.ink,
                        height: 1.3,
                      ),
                    ),
                  ),
                  if (items.isNotEmpty)
                    GestureDetector(
                      onTap: onSeeAll,
                      child: Text(
                        'See all',
                        style: lwText(
                          14,
                          weight: FontWeight.w600,
                          color: context.c(0x65218B),
                          height: 1.3,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          body(
            items.isEmpty
                ? Padding(
                    padding: const EdgeInsets.fromLTRB(16, 22, 16, 22),
                    child: Column(
                      children: [
                        LwSvg(
                          'act_empty_clock',
                          width: 28,
                          height: 28,
                          color: context.c(0xA9B3AE),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          view.emptyTitle,
                          style: lwText(
                            15,
                            weight: FontWeight.w600,
                            color: c.ink,
                            height: 1.3,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          view.emptyBody,
                          textAlign: TextAlign.center,
                          style: lwText(13, color: c.inkSoft, height: 1.3),
                        ),
                      ],
                    ),
                  )
                : Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      children: [
                        for (var i = 0; i < items.length; i++)
                          row(items[i], i == items.length - 1),
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _LevelCard extends StatelessWidget {
  const _LevelCard({required this.view, required this.onTap});

  final HomeView view;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final level = view.level!;
    final total = view.totalLevels ?? 6;
    final hasTotal = total > 0;
    final segments = hasTotal ? (total > 12 ? 12 : total) : 0;
    return LwPressable(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(22),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: const BoxDecoration(
                    color: Color(0x1F7832A1),
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: LwSvg(
                    'level_star',
                    width: 18,
                    height: 18,
                    color: context.c(0x7832A1),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Your level',
                        style: lwText(
                          12,
                          weight: FontWeight.w500,
                          color: c.inkSoft,
                          height: 1.3,
                        ),
                      ),
                      Text(
                        hasTotal
                            ? 'Level $level of $total · ${view.levelLimit}'
                            : 'Level $level · ${view.levelLimit}',
                        style: lwText(
                          15,
                          weight: FontWeight.w700,
                          color: c.ink,
                          height: 1.3,
                        ),
                      ),
                    ],
                  ),
                ),
                LwSvg(
                  'level_chevron',
                  width: 18,
                  height: 18,
                  color: context.c(0xA096A4),
                ),
              ],
            ),
            if (segments > 0) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  for (var i = 0; i < segments; i++) ...[
                    if (i > 0) const SizedBox(width: 6),
                    Expanded(
                      child: Container(
                        height: 8,
                        decoration: BoxDecoration(
                          color: i < level
                              ? context.c(0x8532BC)
                              : context.c(0xEDE1F2),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ],
            const SizedBox(height: 12),
            Text(
              view.levelNote ?? '',
              style: lwText(13, color: c.inkSoft, height: 1.3),
            ),
          ],
        ),
      ),
    );
  }
}

class _HowItWorks extends StatelessWidget {
  const _HowItWorks({required this.firstStepBody});

  final String firstStepBody;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    Widget step(String icon, String title, String body, bool first) => Row(
      children: [
        Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(
            color: first ? const Color(0xFF7832A1) : context.c(0xF2E7F7),
            shape: BoxShape.circle,
          ),
          alignment: Alignment.center,
          child: LwSvg(icon, width: 18, height: 18),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: lwText(
                  14,
                  weight: FontWeight.w600,
                  color: c.ink,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 1),
              Text(body, style: lwText(12, color: c.inkSoft, height: 1.3)),
            ],
          ),
        ),
      ],
    );
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'How LendWise works',
            style: lwText(
              16,
              weight: FontWeight.w700,
              color: c.ink,
              height: 1.3,
            ),
          ),
          const SizedBox(height: 12),
          step('how_1', 'Verify your ID once', firstStepBody, true),
          const SizedBox(height: 12),
          step(
            'how_2',
            'Borrow up to your level',
            'Paid to your MTN or Airtel number',
            false,
          ),
          const SizedBox(height: 12),
          step(
            'how_3',
            'Repay on time, level up',
            'Each on-time loan raises your limit',
            false,
          ),
        ],
      ),
    );
  }
}

/// The purple card with the curved cut-out for the button (Figma
/// "Purple card with curved action cutout"). Drawn at the card's real width
/// and button width so long CTA labels never overlap the curve.
class _HeroShape extends CustomPainter {
  const _HeroShape({this.cutoutWidth = 171});

  final double cutoutWidth;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final cutX = (w - cutoutWidth).clamp(96.0, w - 120.0);
    final path = Path()
      ..moveTo(22, 0)
      ..lineTo(w - 22, 0)
      ..cubicTo(w - 7.333, 0, w, 7.333, w, 22)
      ..lineTo(w, 112)
      ..cubicTo(w, 125.333, w - 7, 132, w - 21, 132)
      ..lineTo(cutX + 23, 132)
      ..cubicTo(cutX + 7.667, 132, cutX, 139.667, cutX, 155)
      ..lineTo(cutX, h - 20)
      ..cubicTo(cutX, h - 6.667, cutX - 7.333, h, cutX - 22, h)
      ..lineTo(22, h)
      ..cubicTo(7.333, h, 0, h - 7.333, 0, h - 22)
      ..lineTo(0, 22)
      ..cubicTo(0, 7.333, 7.333, 0, 22, 0)
      ..close();
    canvas.drawPath(path, Paint()..color = const Color(0xFF9135C7));
  }

  @override
  bool shouldRepaint(_HeroShape old) => old.cutoutWidth != cutoutWidth;
}
