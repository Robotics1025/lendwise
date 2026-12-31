import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'lw_colors.dart';
import 'lw_dark.dart';
import 'lw_text.dart';

/// The app's root navigator, so sheets can open from routing callbacks.
final lwNavigatorKey = GlobalKey<NavigatorState>();

/// An SVG exported from Figma. [color] recolours single-colour icons.
class LwSvg extends StatelessWidget {
  const LwSvg(this.name, {super.key, this.width, this.height, this.color});

  final String name;
  final double? width;
  final double? height;
  final Color? color;

  @override
  Widget build(BuildContext context) => SvgPicture.asset(
    'assets/figma/$name.svg',
    width: width,
    height: height,
    colorFilter: color == null
        ? null
        : ColorFilter.mode(color!, BlendMode.srcIn),
  );
}

enum LwButtonKind {
  yellow,
  disabled,
  secondary,
  sheetSecondary,
  green,
  outline,
}

/// The rounded-rectangle buttons used across the app.
class LwButton extends StatelessWidget {
  const LwButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.kind = LwButtonKind.yellow,
    this.height = 50,
    this.radius = 18,
    this.fontSize = 15,
  });

  final String label;
  final VoidCallback? onPressed;
  final LwButtonKind kind;
  final double height;
  final double radius;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final enabled = onPressed != null;
    final effective = enabled ? kind : LwButtonKind.disabled;
    final (Color fill, Color ink, Color? border) = switch (effective) {
      LwButtonKind.yellow => (
        LwColors.yellow,
        context.isDark ? const Color(0xFF241A27) : LwColors.darkInkOnYellow,
        null,
      ),
      LwButtonKind.disabled => (c.disabledFill, c.disabledInk, null),
      LwButtonKind.secondary => (c.secondaryFill, c.ink, null),
      LwButtonKind.sheetSecondary => (c.sheetSecondary, c.ink, null),
      LwButtonKind.green => (c.stateGreen, c.stateGreenInk, null),
      LwButtonKind.outline => (
        Colors.transparent,
        c.inkStrong,
        c.outlineButton,
      ),
    };
    return Semantics(
      button: true,
      enabled: enabled,
      child: LwPressable(
        onTap: onPressed,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 270),
          curve: Curves.easeOut,
          constraints: BoxConstraints(minHeight: height),
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: BoxDecoration(
            color: fill,
            borderRadius: BorderRadius.circular(radius),
            border: border == null
                ? null
                : Border.all(color: border, width: 1.5),
          ),
          alignment: Alignment.center,
          child: Builder(
            builder: (context) => AnimatedSwitcher(
              duration: const Duration(milliseconds: 180),
              child: LwBusy.of(context)
                  ? LwDots(key: const ValueKey('busy'), color: ink)
                  : AnimatedDefaultTextStyle(
                      key: const ValueKey('label'),
                      duration: const Duration(milliseconds: 270),
                      style: lwText(fontSize, weight: FontWeight.w700, color: ink),
                      child: Text(label, textAlign: TextAlign.center),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Gives touch feedback by dipping the child slightly while pressed.
///
/// When [onTap] starts slow work (it returns a Future), the child stays dipped
/// and dimmed and further taps are ignored until the work ends; widgets inside
/// can show progress through [LwBusy.of].
class LwPressable extends StatefulWidget {
  const LwPressable({super.key, required this.child, this.onTap});

  final Widget child;
  final VoidCallback? onTap;

  @override
  State<LwPressable> createState() => _LwPressableState();
}

class _LwPressableState extends State<LwPressable> {
  bool _down = false;
  bool _busy = false;
  bool _showBusy = false;

  void _set(bool v) {
    if (widget.onTap == null || _busy || _down == v) return;
    setState(() => _down = v);
  }

  Future<void> _tap() async {
    if (_busy || widget.onTap == null) return;
    HapticFeedback.selectionClick();
    final Object? result = (widget.onTap! as dynamic)();
    if (result is! Future) return;
    setState(() => _busy = true);
    // Quick answers never flash a loading state.
    final timer = Future<void>.delayed(const Duration(milliseconds: 160), () {
      if (mounted && _busy) setState(() => _showBusy = true);
    });
    try {
      await result;
    } catch (_) {
      // The caller shows its own error.
    } finally {
      await timer.catchError((_) {});
      if (mounted) {
        setState(() {
          _busy = false;
          _showBusy = false;
          _down = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    // A sheet or page opened by the tap takes over; no progress behind it.
    final busy = _showBusy && (ModalRoute.of(context)?.isCurrent ?? true);
    return GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTapDown: (_) => _set(true),
    onTapUp: (_) => _set(false),
    onTapCancel: () => _set(false),
    onTap: widget.onTap == null ? null : _tap,
    child: AnimatedScale(
      scale: _down || busy ? 0.97 : 1,
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      child: AnimatedOpacity(
        opacity: busy ? 0.85 : 1,
        duration: const Duration(milliseconds: 180),
        child: LwBusy(busy: busy, child: widget.child),
      ),
    ),
  );
  }
}

/// Whether the nearest [LwPressable] is waiting on the work its tap started.
class LwBusy extends InheritedWidget {
  const LwBusy({super.key, required this.busy, required super.child});

  final bool busy;

  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<LwBusy>()?.busy ?? false;

  @override
  bool updateShouldNotify(LwBusy old) => old.busy != busy;
}

/// Three dots that rise one after another: "working on it".
class LwDots extends StatefulWidget {
  const LwDots({super.key, required this.color, this.size = 7});

  final Color color;
  final double size;

  @override
  State<LwDots> createState() => _LwDotsState();
}

class _LwDotsState extends State<LwDots> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))
    ..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Loading',
    child: AnimatedBuilder(
      animation: _c,
      builder: (_, _) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < 3; i++) ...[
            if (i > 0) SizedBox(width: widget.size * 0.8),
            Builder(builder: (_) {
              final t = ((_c.value - i * 0.16) % 1.0);
              final lift = t < 0.4 ? math.sin(t / 0.4 * math.pi) : 0.0;
              return Transform.translate(
                offset: Offset(0, -lift * widget.size * 0.7),
                child: Opacity(
                  opacity: 0.45 + 0.55 * lift,
                  child: Container(
                    width: widget.size,
                    height: widget.size,
                    decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle),
                  ),
                ),
              );
            }),
          ],
        ],
      ),
    ),
  );
}

/// The 48 px arrow used on the code and phone screens.
class LwBackArrow extends StatelessWidget {
  const LwBackArrow({super.key, required this.onTap, this.color});

  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'Back',
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: LwSvg(
        'back_48',
        width: 48,
        height: 48,
        color: color ?? context.lw.backIcon,
      ),
    ),
  );
}

/// The 26 px arrow used on the PIN screens, with a 48 px touch area.
class LwBackSmall extends StatelessWidget {
  const LwBackSmall({super.key, required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'Back',
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: SizedBox(
        width: 48,
        height: 48,
        child: Center(
          child: LwSvg(
            'back_26',
            width: 26,
            height: 26,
            color: context.lw.backIcon,
          ),
        ),
      ),
    ),
  );
}

/// "2 of 3" above sign-up steps.
class LwStepLabel extends StatelessWidget {
  const LwStepLabel(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    textAlign: TextAlign.center,
    style: lwText(12, weight: FontWeight.w500, color: context.lw.stepLabel),
  );
}

/// The lilac number pad that sits at the bottom of the code and PIN screens.
class LwNumberPad extends StatelessWidget {
  const LwNumberPad({super.key, required this.onDigit, required this.onDelete});

  final ValueChanged<String> onDigit;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final bottom = MediaQuery.paddingOf(context).bottom;
    final keyHeight = MediaQuery.sizeOf(context).height < 620 ? 40.0 : 47.0;
    Widget key(String d) => _PadKey(
      height: keyHeight,
      color: c.padKey,
      onTap: () {
        HapticFeedback.selectionClick();
        onDigit(d);
      },
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(
          d,
          style: lwText(23, weight: FontWeight.w500, color: c.ink, height: 1.35),
        ),
      ),
    );
    Widget row(List<Widget> keys) => Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Expanded(child: keys[0]),
          const SizedBox(width: 12),
          Expanded(child: keys[1]),
          const SizedBox(width: 12),
          Expanded(child: keys[2]),
        ],
      ),
    );
    return Container(
      decoration: BoxDecoration(
        color: c.pad,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
      ),
      padding: EdgeInsets.fromLTRB(24, 11, 24, 14 + bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          row([key('1'), key('2'), key('3')]),
          row([key('4'), key('5'), key('6')]),
          row([key('7'), key('8'), key('9')]),
          Row(
            children: [
              Expanded(child: SizedBox(height: keyHeight)),
              const SizedBox(width: 12),
              Expanded(child: key('0')),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  button: true,
                  label: 'Delete',
                  child: _PadKey(
                    height: keyHeight,
                    color: c.padDelete,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      onDelete();
                    },
                    child: LwSvg(
                      'icon_backspace',
                      width: 24,
                      height: 24,
                      color: context.isDark
                          ? const Color(0xFF494050)
                          : const Color(0xFF211825),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PadKey extends StatelessWidget {
  const _PadKey({
    required this.height,
    required this.color,
    required this.onTap,
    required this.child,
  });

  final double height;
  final Color color;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) => Material(
    color: color,
    borderRadius: BorderRadius.circular(17),
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: onTap,
      child: SizedBox(
        height: height,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
          child: Center(child: child),
        ),
      ),
    ),
  );
}

/// Four PIN dots. Entered digits pop in with a short scale.
class LwPinDots extends StatelessWidget {
  const LwPinDots({super.key, required this.filled, this.length = 4});

  final int filled;
  final int length;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 0; i < length; i++) ...[
          if (i > 0) const SizedBox(width: 22),
          TweenAnimationBuilder<double>(
            key: ValueKey('$i-${i < filled}'),
            tween: Tween(begin: i < filled ? 0.6 : 1, end: 1),
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOutBack,
            builder: (_, s, child) => Transform.scale(scale: s, child: child),
            child: Container(
              width: 20,
              height: 20,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: i < filled ? c.ink : Colors.transparent,
                border: Border.all(
                  width: 2,
                  color: i < filled
                      ? c.ink
                      : (context.isDark
                            ? const Color(0xFF494050)
                            : const Color(0xFFB7C1BB)),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// The six SMS code boxes, split three and three by a dash.
class LwCodeBoxes extends StatelessWidget {
  const LwCodeBoxes({super.key, required this.code});

  final String code;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final complete = code.length == 6;
    return LayoutBuilder(builder: (context, box) {
    // Six 44-wide boxes need about 330 points; smaller phones shrink them.
    final w = box.maxWidth.isFinite ? ((box.maxWidth - 5 * 8 - 18) / 6).clamp(30.0, 44.0) : 44.0;
    return _boxes(context, c, complete, w);
    });
  }

  Widget _boxes(BuildContext context, LwColors c, bool complete, double w) {
    Widget box(int i) {
      final digit = i < code.length ? code[i] : null;
      final active = !complete && i == code.length;
      return AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        width: w,
        height: w * 60 / 44,
        decoration: BoxDecoration(
          color: c.codeBox,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            width: active || (complete && i == 0) ? 2 : 1,
            color: complete
                ? c.codeBoxFilledBorder
                : active
                ? c.codeBoxActive
                : (digit != null ? c.codeBoxFilledBorder : c.codeBoxBorder),
          ),
        ),
        alignment: Alignment.center,
        child: digit == null
            ? null
            : Text(
                digit,
                style: lwText(19, weight: FontWeight.w700, color: c.ink),
              ),
      );
    }

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        box(0),
        const SizedBox(width: 8),
        box(1),
        const SizedBox(width: 8),
        box(2),
        const SizedBox(width: 8),
        Container(width: 10, height: 2, color: LwColors.dashGrey),
        const SizedBox(width: 8),
        box(3),
        const SizedBox(width: 8),
        box(4),
        const SizedBox(width: 8),
        box(5),
      ],
    );
  }
}

/// Full-page message with a round icon badge: no internet, update, signed out.
class LwStateScreen extends StatelessWidget {
  const LwStateScreen({
    super.key,
    required this.icon,
    required this.badge,
    required this.title,
    required this.body,
    required this.buttons,
  });

  final String icon;
  final Color badge;
  final String title;
  final String body;
  final List<Widget> buttons;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Scaffold(
      backgroundColor: context.isDark ? c.page : Colors.white,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(
              children: [
                Expanded(
                  child: LayoutBuilder(
                    builder: (context, box) => SingleChildScrollView(
                      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(
                          minHeight: (box.maxHeight - 32).clamp(0.0, double.infinity),
                        ),
                        child: IntrinsicHeight(
                          child: Column(
                            children: [
                              const Spacer(),
                              Container(
                                width: 112,
                                height: 112,
                                decoration: BoxDecoration(
                                  color: badge.withValues(alpha: 0.12),
                                  shape: BoxShape.circle,
                                ),
                                alignment: Alignment.center,
                                child: Container(
                                  width: 72,
                                  height: 72,
                                  decoration: BoxDecoration(
                                    color: badge,
                                    shape: BoxShape.circle,
                                  ),
                                  alignment: Alignment.center,
                                  child: LwSvg(icon, width: 34, height: 34),
                                ),
                              ),
                              const SizedBox(height: 14),
                              Text(
                                title,
                                textAlign: TextAlign.center,
                                style: lwText(
                                  26,
                                  weight: FontWeight.w700,
                                  color: c.inkStrong,
                                  height: 1.35,
                                ),
                              ),
                              const SizedBox(height: 14),
                              ConstrainedBox(
                                constraints: const BoxConstraints(maxWidth: 330),
                                child: Text(
                                  body,
                                  textAlign: TextAlign.center,
                                  style: lwText(
                                    16,
                                    color: context.isDark ? c.inkSoft : LwColors.offlineGrey,
                                    height: 1.35,
                                  ),
                                ),
                              ),
                              const Spacer(),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                  child: Column(
                    children: [
                      for (var i = 0; i < buttons.length; i++) ...[
                        if (i > 0) const SizedBox(height: 12),
                        buttons[i],
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom sheet frame from the prototype overlays: shade, 32 px corners, grabber.
Future<T?> showLwSheet<T>(BuildContext context, WidgetBuilder builder) {
  final c = context.lw;
  final target = lwNavigatorKey.currentContext ?? context;
  return showModalBottomSheet<T>(
    context: target,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: BoxConstraints(
      maxWidth: 520,
      maxHeight: MediaQuery.sizeOf(target).height * 0.9,
    ),
    backgroundColor: c.sheet,
    barrierColor: c.shade,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
    ),
    sheetAnimationStyle: const AnimationStyle(
      duration: Duration(milliseconds: 180),
      curve: Curves.easeOut,
      reverseDuration: Duration(milliseconds: 180),
    ),
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 12),
            Center(
              child: Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: c.grabber,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Flexible(child: builder(ctx)),
          ],
        ),
      ),
    ),
  );
}

/// The step layout used through ID checks and borrowing: back arrow at the
/// top left, an optional purple or green "Help" link at the top right, the
/// content, and the main button 24 px above the home indicator.
class LwFlowScaffold extends StatelessWidget {
  const LwFlowScaffold({
    super.key,
    required this.onBack,
    required this.body,
    this.bottom,
    this.onHelp,
    this.helpColor,
    this.background,
    this.scroll = true,
  });

  final VoidCallback onBack;
  final VoidCallback? onHelp;
  final Color? helpColor;
  final Widget body;
  final Widget? bottom;
  final Color? background;
  final bool scroll;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final content = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 22),
      child: body,
    );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: context.isDark
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: background ?? c.page,
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 58),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(11, 1, 9, 0),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          LwBackArrow(onTap: onBack, color: c.inkStrong),
                          if (onHelp != null) ...[
                            const SizedBox(width: 8),
                            Expanded(
                              child: Align(
                                alignment: Alignment.topRight,
                                child: Semantics(
                                  button: true,
                                  child: GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: onHelp,
                                    child: ConstrainedBox(
                                      constraints: const BoxConstraints(
                                        minWidth: 48,
                                        minHeight: 48,
                                      ),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 12,
                                          vertical: 11,
                                        ),
                                        child: Text(
                                          'Help',
                                          style: lwText(
                                            17,
                                            weight: FontWeight.w700,
                                            color: helpColor ?? const Color(0xFF7832A1),
                                            height: 1.35,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  Expanded(
                    child: scroll ? SingleChildScrollView(child: content) : content,
                  ),
                  if (bottom != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(22, 12, 22, 8),
                      child: bottom,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}


/// The LendWise mark in a lavender circle: who automatic messages come from.
class LwBrandAvatar extends StatelessWidget {
  const LwBrandAvatar({super.key, this.size = 32});

  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: context.c(0xF0E6F5), shape: BoxShape.circle),
        alignment: Alignment.center,
        child: LwSvg('card_symbol', width: size * 0.55, height: size * 0.55),
      );
}

/// A person's photo, else their initials, else a person icon.
///
/// When [verified] is true, wraps the avatar in a golden verified ring and
/// checkmark seal (or an overlapping golden "Verified" pill when
/// [showVerifiedLabel] is true).
class LwPersonAvatar extends StatelessWidget {
  const LwPersonAvatar({
    super.key,
    this.image,
    this.name,
    this.size = 32,
    this.verified = false,
    this.showVerifiedLabel = false,
  });

  final ImageProvider? image;
  final String? name;
  final double size;
  final bool verified;
  final bool showVerifiedLabel;

  @override
  Widget build(BuildContext context) {
    final initials = (name ?? '')
        .trim()
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .take(2)
        .map((w) => w[0].toUpperCase())
        .join();
    final avatar = CircleAvatar(
      radius: size / 2,
      backgroundColor: context.lw.lavender,
      backgroundImage: image,
      child: image != null
          ? null
          : initials.isNotEmpty
              ? Text(initials,
                  style: lwText(size * 0.38, weight: FontWeight.w700, color: context.lw.inkPurple))
              : LwSvg('nav_account', width: size * 0.5, height: size * 0.5, color: context.lw.inkPurple),
    );
    if (!verified) return avatar;

    final ringWidth = size >= 72 ? 3.5 : 2.2;
    const goldGradient = LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: [
        Color(0xFFFFF1A8),
        Color(0xFFF3C63F),
        Color(0xFFD4A017),
        Color(0xFFA67400),
      ],
    );
    final framed = Container(
      padding: EdgeInsets.all(ringWidth),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: goldGradient,
        boxShadow: [
          BoxShadow(
            color: const Color(0x4AD4A017),
            blurRadius: size >= 72 ? 12 : 6,
            spreadRadius: 0.5,
          ),
        ],
      ),
      child: Container(
        padding: const EdgeInsets.all(1.5),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: context.lw.surface,
        ),
        child: avatar,
      ),
    );

    if (showVerifiedLabel) {
      return Semantics(
        label: 'Verified profile',
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.center,
          children: [
            framed,
            Positioned(
              bottom: -10,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF6D6),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFE5B93B)),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x26D4A017),
                      blurRadius: 6,
                      offset: Offset(0, 2),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.verified_rounded, size: 13, color: Color(0xFF9A6B00)),
                    const SizedBox(width: 4),
                    Text(
                      'Verified',
                      style: lwText(11.5, weight: FontWeight.w700, color: const Color(0xFF7A5200)),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
    }

    final sealSize = (size * 0.36).clamp(13.0, 18.0);
    return Semantics(
      label: 'Verified profile',
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          framed,
          Positioned(
            right: -1,
            bottom: -1,
            child: Container(
              width: sealSize,
              height: sealSize,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: goldGradient,
                border: Border.all(color: context.lw.surface, width: 1.5),
              ),
              alignment: Alignment.center,
              child: Icon(
                Icons.check_rounded,
                size: sealSize * 0.65,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ),
    );
  }
}


/// The MTN or Airtel badge for a mobile money number, or nothing for another network.
/// [label] is a payout label such as "Airtel 0700 000 001" or a phone number.
class NetworkLogo extends StatelessWidget {
  const NetworkLogo(this.label, {super.key, this.size = 22});

  final String label;
  final double size;

  static String? assetFor(String label) {
    final l = label.toLowerCase();
    if (l.startsWith('mtn')) return 'assets/networks/mtn.png';
    if (l.startsWith('airtel')) return 'assets/networks/airtel.svg';
    final digits = label.replaceAll(RegExp(r'\D'), '');
    final local = digits.startsWith('256') ? digits.substring(3) : digits.replaceFirst(RegExp('^0'), '');
    if (RegExp(r'^7[678]').hasMatch(local)) return 'assets/networks/mtn.png';
    if (RegExp(r'^7[045]').hasMatch(local)) return 'assets/networks/airtel.svg';
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final asset = assetFor(label);
    if (asset == null) return const SizedBox.shrink();
    if (asset.endsWith('.svg')) {
      return Container(
        width: size,
        height: size,
        padding: EdgeInsets.all(size * 0.1),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(size * 0.28),
          border: Border.all(color: const Color(0xFFE7DCEB), width: 0.75),
        ),
        child: SvgPicture.asset(asset, fit: BoxFit.contain),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.28),
      child: Image.asset(asset, width: size, height: size, fit: BoxFit.cover),
    );
  }
}

/// "[logo] Sent to Airtel 0700 000 001" on one line.
class PayoutLine extends StatelessWidget {
  const PayoutLine(this.label, {super.key, required this.text, required this.style, this.center = false});

  final String label;
  final String text;
  final TextStyle style;
  final bool center;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: center ? MainAxisAlignment.center : MainAxisAlignment.start,
        children: [
          if (NetworkLogo.assetFor(label) != null) ...[
            NetworkLogo(label, size: (style.fontSize ?? 14) + 8),
            const SizedBox(width: 8),
          ],
          Flexible(child: Text(text, style: style)),
        ],
      );
}
