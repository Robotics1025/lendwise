import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'lw_colors.dart';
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
          height: height,
          width: double.infinity,
          decoration: BoxDecoration(
            color: fill,
            borderRadius: BorderRadius.circular(radius),
            border: border == null
                ? null
                : Border.all(color: border, width: 1.5),
          ),
          alignment: Alignment.center,
          child: AnimatedDefaultTextStyle(
            duration: const Duration(milliseconds: 270),
            style: lwText(fontSize, weight: FontWeight.w700, color: ink),
            child: Text(label),
          ),
        ),
      ),
    );
  }
}

/// Gives touch feedback by dipping the child slightly while pressed.
class LwPressable extends StatefulWidget {
  const LwPressable({super.key, required this.child, this.onTap});

  final Widget child;
  final VoidCallback? onTap;

  @override
  State<LwPressable> createState() => _LwPressableState();
}

class _LwPressableState extends State<LwPressable> {
  bool _down = false;

  void _set(bool v) {
    if (widget.onTap == null || _down == v) return;
    setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTapDown: (_) => _set(true),
    onTapUp: (_) => _set(false),
    onTapCancel: () => _set(false),
    onTap: widget.onTap,
    child: AnimatedScale(
      scale: _down ? 0.97 : 1,
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      child: widget.child,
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
    Widget key(String d) => _PadKey(
      color: c.padKey,
      onTap: () {
        HapticFeedback.selectionClick();
        onDigit(d);
      },
      child: Text(
        d,
        style: lwText(23, weight: FontWeight.w500, color: c.ink, height: 1.35),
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
              const Expanded(child: SizedBox(height: 47)),
              const SizedBox(width: 12),
              Expanded(child: key('0')),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  button: true,
                  label: 'Delete',
                  child: _PadKey(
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
    required this.color,
    required this.onTap,
    required this.child,
  });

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
      child: SizedBox(height: 47, child: Center(child: child)),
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
    Widget box(int i) {
      final digit = i < code.length ? code[i] : null;
      final active = !complete && i == code.length;
      return AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        width: 44,
        height: 60,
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
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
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
              SizedBox(
                width: 330,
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
              for (var i = 0; i < buttons.length; i++) ...[
                if (i > 0) const SizedBox(height: 12),
                buttons[i],
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Bottom sheet frame from the prototype overlays: shade, 32 px corners, grabber.
Future<T?> showLwSheet<T>(BuildContext context, WidgetBuilder builder) {
  final c = context.lw;
  return showModalBottomSheet<T>(
    context: lwNavigatorKey.currentContext ?? context,
    isScrollControlled: true,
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
    builder: (ctx) => SafeArea(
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
          builder(ctx),
        ],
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
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                height: 58,
                child: Stack(
                  children: [
                    Positioned(
                      left: 11,
                      top: 1,
                      child: LwBackArrow(onTap: onBack, color: c.inkStrong),
                    ),
                    if (onHelp != null)
                      Positioned(
                        right: 21,
                        top: 12,
                        child: GestureDetector(
                          onTap: onHelp,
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
                  ],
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
    );
  }
}
