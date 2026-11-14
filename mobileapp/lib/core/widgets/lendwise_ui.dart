import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_400.dart';
import 'package:flutter/services.dart';

import '../theme/lendwise_tokens.dart';
import 'lendwise_mark.dart';

export 'lendwise_mark.dart'
    show
        LendwiseMark,
        LendwiseWordmark,
        MarkPainter,
        markColorOf,
        markGreen,
        markNavy;

extension LendwiseContext on BuildContext {
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
  LendwiseColors get lw => isDark ? LendwiseColors.dark : LendwiseColors.light;

  /// Navy on light surfaces, mint on dark ones, where navy would disappear.
  Color get lwPrimary => isDark ? lw.brandMint : lw.brandNavy;
  Color get lwOnPrimary => isDark ? lw.brandNavy : Colors.white;
}

/// The design tokens' `shadow-3`, for primary cards; none on dark surfaces.
List<BoxShadow> softShadow(BuildContext context) => context.isDark
    ? const []
    : const [
        BoxShadow(
          color: Color(0x1F07213C),
          blurRadius: 24,
          offset: Offset(0, 12),
        ),
        BoxShadow(
          color: Color(0x1407213C),
          blurRadius: 8,
          offset: Offset(0, 4),
        ),
      ];

/// A bottom sheet that slides up while the page behind it blurs.
Future<T?> showBlurSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  bool dismissible = true,
}) => showGeneralDialog<T>(
  context: context,
  barrierDismissible: dismissible,
  barrierLabel: 'Close',
  barrierColor: Colors.transparent,
  transitionDuration: const Duration(milliseconds: 280),
  pageBuilder: (sheet, _, _) => Align(
    alignment: Alignment.bottomCenter,
    child: Material(
      color: sheet.lw.surface,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Every sheet gets a grab handle and a close button.
              SizedBox(
                height: 48,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: sheet.lw.textMuted.withValues(alpha: 0.3),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                    if (dismissible)
                      Positioned(
                        right: 8,
                        child: IconButton(
                          key: const ValueKey('sheet-close'),
                          tooltip: 'Close',
                          style: IconButton.styleFrom(
                            backgroundColor: sheet.lw.surfaceRaised,
                          ),
                          icon: Icon(
                            LucideIcons400.x,
                            size: 20,
                            color: sheet.lw.text,
                          ),
                          onPressed: () => Navigator.of(sheet).pop(),
                        ),
                      ),
                  ],
                ),
              ),
              Flexible(child: builder(sheet)),
            ],
          ),
        ),
      ),
    ),
  ),
  transitionBuilder: (_, animation, _, child) {
    final curved = CurvedAnimation(
      parent: animation,
      curve: Curves.easeOutCubic,
    );
    return AnimatedBuilder(
      animation: curved,
      builder: (_, sheet) => BackdropFilter(
        filter: ui.ImageFilter.blur(
          sigmaX: 8 * curved.value,
          sigmaY: 8 * curved.value,
        ),
        child: ColoredBox(
          color: Colors.black.withValues(alpha: 0.28 * curved.value),
          child: sheet,
        ),
      ),
      child: SlideTransition(
        position: Tween(
          begin: const Offset(0, 1),
          end: Offset.zero,
        ).animate(curved),
        child: child,
      ),
    );
  },
);

/// Fades and lifts its child into place once, after [delay].
class Appear extends StatelessWidget {
  final Widget child;
  final int delay;
  const Appear({super.key, required this.child, this.delay = 0});

  @override
  Widget build(BuildContext context) {
    const motion = 360;
    final total = delay + motion;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(
        milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : total,
      ),
      curve: Interval(delay / total, 1, curve: Curves.easeOutCubic),
      builder: (_, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(0, 14 * (1 - value)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// Shrinks its child slightly while it is pressed.
class PressScale extends StatefulWidget {
  final Widget child;
  const PressScale({super.key, required this.child});

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  void _set(bool down) => setState(() => _down = down);

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => _set(true),
    onPointerUp: (_) => _set(false),
    onPointerCancel: (_) => _set(false),
    child: AnimatedScale(
      scale: _down ? 0.97 : 1,
      duration: const Duration(milliseconds: 110),
      child: widget.child,
    ),
  );
}

/// Shakes its child sideways whenever [trigger] increases.
class Shake extends StatefulWidget {
  final int trigger;
  final Widget child;
  const Shake({super.key, required this.trigger, required this.child});

  @override
  State<Shake> createState() => _ShakeState();
}

class _ShakeState extends State<Shake> with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 380),
  );

  @override
  void didUpdateWidget(Shake oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.trigger > oldWidget.trigger &&
        !MediaQuery.disableAnimationsOf(context)) {
      _controller.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _controller,
    builder: (_, child) => Transform.translate(
      offset: Offset(
        math.sin(_controller.value * math.pi * 6) * 9 * (1 - _controller.value),
        0,
      ),
      child: child,
    ),
    child: widget.child,
  );
}

class LoadingView extends StatelessWidget {
  const LoadingView({super.key});

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          'Loading…',
          style: TextStyle(color: context.lw.text, fontSize: 16),
        ),
        const SizedBox(height: 16),
        CircularProgressIndicator(color: context.lwPrimary),
      ],
    ),
  );
}

/// A progress line that eases to [value] with a soft glow under its filled part.
class GlowProgress extends StatelessWidget {
  final double value;
  const GlowProgress({super.key, required this.value});

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(end: value),
    duration: const Duration(milliseconds: 420),
    curve: Curves.easeOutCubic,
    builder: (context, current, _) => Stack(
      children: [
        Container(
          height: 6,
          decoration: BoxDecoration(
            color: context.lw.brandMint.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        FractionallySizedBox(
          widthFactor: current.clamp(0, 1),
          child: Container(
            height: 6,
            decoration: BoxDecoration(
              color: context.lw.brandMint,
              borderRadius: BorderRadius.circular(3),
              boxShadow: [
                BoxShadow(
                  color: context.lw.brandMint.withValues(alpha: 0.55),
                  blurRadius: 14,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

class LendwiseLogo extends StatelessWidget {
  final double size;
  const LendwiseLogo({super.key, this.size = 44});

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'LendWise',
    excludeSemantics: true,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        LendwiseMark(size: size),
        SizedBox(height: size * 0.16),
        LendwiseWordmark(fontSize: size * 0.42),
      ],
    ),
  );
}

class PrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool accent;
  final bool busy;

  /// Shown under the button while it is disabled, so the borrower knows what is missing.
  final String? disabledReason;
  const PrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.accent = false,
    this.busy = false,
    this.disabledReason,
  });

  @override
  Widget build(BuildContext context) {
    final background = accent ? context.lw.brandMint : context.lwPrimary;
    final foreground = accent ? context.lw.brandNavy : context.lwOnPrimary;
    final reason = disabledReason;
    final button = _button(context, background, foreground);
    if (onPressed != null || busy || reason == null) return button;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        button,
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(
            reason,
            textAlign: TextAlign.center,
            style: TextStyle(color: context.lw.textMuted, fontSize: 14),
          ),
        ),
      ],
    );
  }

  Widget _button(BuildContext context, Color background, Color foreground) {
    return PressScale(
      child: SizedBox(
        width: double.infinity,
        height: 58,
        child: FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: background,
            foregroundColor: foreground,
            disabledBackgroundColor: context.lw.surfaceRaised,
            disabledForegroundColor: context.lw.textMuted,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(29),
            ),
            textStyle: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w600,
              letterSpacing: 0.6,
            ),
          ),
          onPressed: busy ? null : onPressed,
          child: busy
              ? SizedBox.square(
                  dimension: 22,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    color: context.lw.textMuted,
                  ),
                )
              : Text(label),
        ),
      ),
    );
  }
}

class PillField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final TextInputType? keyboardType;
  final bool obscure;
  final int? maxLength;
  final ValueChanged<String>? onChanged;
  final List<TextInputFormatter>? inputFormatters;
  final String? errorText;
  const PillField({
    super.key,
    required this.controller,
    required this.hint,
    this.keyboardType,
    this.obscure = false,
    this.maxLength,
    this.onChanged,
    this.inputFormatters,
    this.errorText,
  });

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color color, double width) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(34),
      borderSide: BorderSide(color: color, width: width),
    );
    return TextField(
      controller: controller,
      keyboardType: keyboardType,
      obscureText: obscure,
      maxLength: maxLength,
      onChanged: onChanged,
      inputFormatters: inputFormatters,
      style: TextStyle(color: context.lw.text, fontSize: 18),
      decoration: InputDecoration(
        labelText: hint,
        errorText: errorText,
        errorMaxLines: 3,
        counterText: '',
        filled: false,
        floatingLabelStyle: TextStyle(color: context.lw.text),
        labelStyle: TextStyle(color: context.lw.textMuted, fontSize: 18),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 22,
          vertical: 20,
        ),
        enabledBorder: border(context.lw.textMuted, 1),
        focusedBorder: border(context.lwPrimary, 2),
      ),
    );
  }
}

/// A Uganda mobile number with its leading zero, shown as 070-164-8706.
class UgandaNumberFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.startsWith('256')) digits = '0${digits.substring(3)}';
    if (digits.startsWith('7')) digits = '0$digits';
    if (digits.length > 10) digits = digits.substring(0, 10);
    final buffer = StringBuffer();
    for (var index = 0; index < digits.length; index++) {
      if (index == 3 || index == 6) buffer.write('-');
      buffer.write(digits[index]);
    }
    final text = buffer.toString();
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}

class ErrorLine extends StatelessWidget {
  final String? message;
  const ErrorLine(this.message, {super.key});

  @override
  Widget build(BuildContext context) => message == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 14),
          child: Semantics(
            liveRegion: true,
            child: Text(
              message!,
              style: TextStyle(color: context.lw.danger, fontSize: 15),
            ),
          ),
        );
}

/// Top bar, centred logo, optional step title and a scrolling form.
class FormPage extends StatelessWidget {
  final String? stepTitle;
  final VoidCallback? onBack;
  final bool centered;
  final List<Widget> children;
  const FormPage({
    super.key,
    this.stepTitle,
    this.onBack,
    this.centered = false,
    required this.children,
  });

  Widget _centered(Widget logo) => LayoutBuilder(
    builder: (context, constraints) => SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: constraints.maxHeight - 48),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [logo, const SizedBox(height: 36), ...children],
          ),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    appBar: AppBar(
      backgroundColor: context.lw.surface,
      surfaceTintColor: Colors.transparent,
      shape: centered
          ? null
          : Border(bottom: BorderSide(color: context.lw.surfaceRaised)),
      automaticallyImplyLeading: false,
      leading: onBack == null
          ? null
          : IconButton(
              tooltip: 'Back',
              icon: Icon(LucideIcons400.arrowLeft, color: context.lw.text),
              onPressed: onBack,
            ),
    ),
    body: SafeArea(
      child: centered
          ? _centered(const LendwiseLogo(size: 56))
          : ListView(
              padding: const EdgeInsets.fromLTRB(22, 28, 22, 24),
              children: [
                const Center(child: LendwiseLogo()),
                if (stepTitle != null) ...[
                  const SizedBox(height: 32),
                  Center(
                    child: Text(
                      stepTitle!,
                      style: TextStyle(
                        color: context.lw.text,
                        fontSize: 23,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 32),
                ...children,
              ],
            ),
    ),
  );
}

class SectionHeading extends StatelessWidget {
  final String title;
  final String? body;
  final bool centered;
  const SectionHeading(
    this.title, {
    super.key,
    this.body,
    this.centered = false,
  });

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 24),
    child: Column(
      crossAxisAlignment: centered
          ? CrossAxisAlignment.center
          : CrossAxisAlignment.start,
      children: [
        Text(
          title,
          textAlign: centered ? TextAlign.center : TextAlign.start,
          style: TextStyle(
            color: context.lw.text,
            fontSize: 25,
            fontWeight: FontWeight.w700,
          ),
        ),
        if (body != null) ...[
          const SizedBox(height: 16),
          Text(
            body!,
            textAlign: centered ? TextAlign.center : TextAlign.start,
            style: TextStyle(
              color: context.lw.text,
              fontSize: 17,
              height: 1.45,
            ),
          ),
        ],
      ],
    ),
  );
}

/// The logo above a bold message, for a moment the borrower has to wait.
class WaitingPage extends StatelessWidget {
  final String title;
  final String body;
  final Widget? action;
  const WaitingPage({
    super.key,
    required this.title,
    required this.body,
    this.action,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.lw.surface,
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const LendwiseLogo(size: 56),
            const SizedBox(height: 40),
            Text(
              title,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 29,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 24),
            Text(
              body,
              style: TextStyle(
                color: context.lw.text,
                fontSize: 17,
                height: 1.45,
              ),
            ),
            if (action != null) ...[const SizedBox(height: 32), action!],
          ],
        ),
      ),
    ),
  );
}

/// Uganda shillings with thousands separators, from the API's decimal string.
String shillings(Object? amount) {
  final whole = '$amount'.split('.').first;
  final grouped = whole.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  return 'UGX $grouped';
}

/// The fixed bar at the top of every tab: the logo, an optional centred title and actions.
/// The page content scrolls beneath it.
class TabHeader extends StatelessWidget {
  final String? title;
  final List<Widget> actions;
  final bool dark;
  const TabHeader({
    super.key,
    this.title,
    this.actions = const [],
    this.dark = false,
  });

  @override
  Widget build(BuildContext context) {
    final background = dark ? context.lw.brandNavy2 : context.lw.surface;
    final foreground = dark ? Colors.white : context.lw.text;
    final bar = Container(
      color: background,
      child: SafeArea(
        bottom: false,
        child: Container(
          height: 60,
          width: double.infinity,
          decoration: BoxDecoration(
            border: dark
                ? null
                : Border(bottom: BorderSide(color: context.lw.surfaceRaised)),
          ),
          child: Stack(
            alignment: Alignment.center,
            children: [
              Positioned(
                left: 22,
                child: LendwiseMark(
                  size: 32,
                  color: dark ? Colors.white : null,
                ),
              ),
              if (title != null)
                Text(
                  title!,
                  style: TextStyle(
                    color: foreground,
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              Positioned(
                right: 8,
                child: Row(mainAxisSize: MainAxisSize.min, children: actions),
              ),
            ],
          ),
        ),
      ),
    );
    return dark
        ? AnnotatedRegion<SystemUiOverlayStyle>(
            value: SystemUiOverlayStyle.light,
            child: bar,
          )
        : bar;
  }
}
