import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'lw_colors.dart';
import 'lw_widgets.dart' show lwNavigatorKey;

/// Popups that tell the borrower what just happened: a "working" card while something is sent,
/// then an animated tick (or cross) with one plain sentence. Use [lwWorking] around a call and
/// [lwDone] / [lwFailed] after it; [lwToast] for small confirmations.

/// Shows "title" with a spinner while [task] runs (at least ~0.8 s so it reads as feedback),
/// then closes. Errors are rethrown after the card closes.
Future<T> lwWorking<T>(BuildContext context, String title, Future<T> Function() task) async {
  final ctx = lwNavigatorKey.currentContext ?? context;
  final navigator = Navigator.of(ctx, rootNavigator: true);
  var open = true;
  unawaited(
    showGeneralDialog<void>(
      context: ctx,
      barrierDismissible: false,
      barrierColor: Colors.black.withValues(alpha: 0.35),
      transitionDuration: const Duration(milliseconds: 220),
      pageBuilder: (_, _, _) => PopScope(
        canPop: false,
        child: _Card(child: _Working(title: title)),
      ),
      transitionBuilder: _popIn,
    ).whenComplete(() => open = false),
  );
  final started = DateTime.now();
  try {
    final result = await task();
    final left = const Duration(milliseconds: 800) - DateTime.now().difference(started);
    if (left > Duration.zero) await Future<void>.delayed(left);
    return result;
  } finally {
    if (open && navigator.mounted) navigator.pop();
  }
}

/// An animated green tick, a title and one sentence. Closes on "Done" or after [autoClose].
Future<void> lwDone(BuildContext context, String title, String message, {Duration? autoClose}) =>
    _result(context, title, message, success: true, autoClose: autoClose);

/// An animated red cross with what went wrong.
Future<void> lwFailed(BuildContext context, String title, String message) =>
    _result(context, title, message, success: false);

Future<void> _result(BuildContext context, String title, String message, {required bool success, Duration? autoClose}) {
  final ctx = lwNavigatorKey.currentContext ?? context;
  final navigator = Navigator.of(ctx, rootNavigator: true);
  var open = true;
  if (autoClose != null) {
    Future<void>.delayed(autoClose, () {
      if (open && navigator.mounted) navigator.pop();
    });
  }
  return showGeneralDialog<void>(
    context: ctx,
    barrierDismissible: true,
    barrierLabel: 'Close',
    barrierColor: Colors.black.withValues(alpha: 0.35),
    transitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (ctx, _, _) => _Card(
      child: _Result(title: title, message: message, success: success, onClose: () => Navigator.of(ctx).pop()),
    ),
    transitionBuilder: _popIn,
  ).whenComplete(() => open = false);
}

/// A short message that slides in from the top and leaves by itself.
void lwToast(BuildContext context, String message, {bool success = true}) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  late OverlayEntry entry;
  entry = OverlayEntry(
    builder: (_) => _Toast(message: message, success: success, onGone: () => entry.remove()),
  );
  overlay.insert(entry);
}

Widget _popIn(BuildContext context, Animation<double> a, Animation<double> b, Widget child) {
  final curved = CurvedAnimation(parent: a, curve: Curves.easeOutBack, reverseCurve: Curves.easeIn);
  return FadeTransition(
    opacity: a,
    child: ScaleTransition(scale: Tween(begin: 0.85, end: 1.0).animate(curved), child: child),
  );
}

class _Card extends StatelessWidget {
  const _Card({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
        child: Material(
          color: c.surface,
          borderRadius: BorderRadius.circular(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 360),
            child: Padding(padding: const EdgeInsets.fromLTRB(24, 28, 24, 24), child: child),
          ),
        ),
      ),
    );
  }
}

class _Working extends StatelessWidget {
  const _Working({required this.title});
  final String title;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          width: 56,
          height: 56,
          child: CircularProgressIndicator(strokeWidth: 4, color: c.inkPurple, backgroundColor: c.lavender),
        ),
        const SizedBox(height: 20),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(fontFamily: 'DM Sans', fontSize: 18, fontWeight: FontWeight.w700, color: c.inkStrong),
        ),
        const SizedBox(height: 6),
        Text(
          'Please wait…',
          style: TextStyle(fontFamily: 'DM Sans', fontSize: 13, color: c.inkSoft),
        ),
      ],
    );
  }
}

class _Result extends StatelessWidget {
  const _Result({required this.title, required this.message, required this.success, required this.onClose});
  final String title;
  final String message;
  final bool success;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final tone = success ? c.stateGreen : LwColors.coral;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _Mark(success: success, color: tone),
        const SizedBox(height: 18),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(fontFamily: 'DM Sans', fontSize: 20, fontWeight: FontWeight.w700, color: c.inkStrong),
        ),
        const SizedBox(height: 8),
        Text(
          message,
          textAlign: TextAlign.center,
          style: TextStyle(fontFamily: 'DM Sans', fontSize: 14, height: 1.4, color: c.inkSoft),
        ),
        const SizedBox(height: 22),
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: onClose,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
                backgroundColor: success ? c.inkNavy : LwColors.coral,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              ),
              child: Text(
                success ? 'Done' : 'OK',
                textAlign: TextAlign.center,
                style: const TextStyle(fontFamily: 'DM Sans', fontSize: 15, fontWeight: FontWeight.w600),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Draws the ring, then the tick (or cross), like SweetAlert's success icon.
class _Mark extends StatefulWidget {
  const _Mark({required this.success, required this.color});
  final bool success;
  final Color color;

  @override
  State<_Mark> createState() => _MarkState();
}

class _MarkState extends State<_Mark> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 750))
    ..forward();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduce) _c.value = 1;
    return AnimatedBuilder(
      animation: _c,
      builder: (_, _) => SizedBox(
        width: 76,
        height: 76,
        child: CustomPaint(painter: _MarkPainter(_c.value, widget.success, widget.color)),
      ),
    );
  }
}

class _MarkPainter extends CustomPainter {
  _MarkPainter(this.t, this.success, this.color);
  final double t;
  final bool success;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final ring = (t / 0.55).clamp(0.0, 1.0);
    final stroke = (((t - 0.45) / 0.55)).clamp(0.0, 1.0);
    final center = size.center(Offset.zero);
    final r = size.width / 2 - 3;
    canvas.drawCircle(center, r, Paint()..color = color.withValues(alpha: 0.12 * ring));
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: r),
      -math.pi / 2,
      2 * math.pi * Curves.easeOut.transform(ring),
      false,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4
        ..strokeCap = StrokeCap.round,
    );
    if (stroke == 0) return;
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 5
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final w = size.width;
    if (success) {
      final a = Offset(w * 0.30, w * 0.52), b = Offset(w * 0.44, w * 0.66), d = Offset(w * 0.71, w * 0.38);
      final first = (stroke / 0.4).clamp(0.0, 1.0);
      final second = ((stroke - 0.4) / 0.6).clamp(0.0, 1.0);
      final path = Path()..moveTo(a.dx, a.dy);
      path.lineTo(a.dx + (b.dx - a.dx) * first, a.dy + (b.dy - a.dy) * first);
      if (second > 0) path.lineTo(b.dx + (d.dx - b.dx) * second, b.dy + (d.dy - b.dy) * second);
      canvas.drawPath(path, p);
    } else {
      final e = Curves.easeOut.transform(stroke);
      final lo = w * 0.34, hi = w * 0.66;
      canvas.drawLine(Offset(lo, lo), Offset(lo + (hi - lo) * e, lo + (hi - lo) * e), p);
      canvas.drawLine(Offset(hi, lo), Offset(hi - (hi - lo) * e, lo + (hi - lo) * e), p);
    }
  }

  @override
  bool shouldRepaint(_MarkPainter old) => old.t != t;
}

class _Toast extends StatefulWidget {
  const _Toast({required this.message, required this.success, required this.onGone});
  final String message;
  final bool success;
  final VoidCallback onGone;

  @override
  State<_Toast> createState() => _ToastState();
}

class _ToastState extends State<_Toast> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 260));

  @override
  void initState() {
    super.initState();
    _c.forward();
    Future<void>.delayed(const Duration(milliseconds: 2600), () async {
      if (!mounted) return;
      await _c.reverse();
      widget.onGone();
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.lw;
    final tone = widget.success ? c.stateGreen : LwColors.coral;
    return Positioned(
      left: 16,
      right: 16,
      top: MediaQuery.paddingOf(context).top + 12,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 480),
          child: SizedBox(
            width: double.infinity,
            child: SlideTransition(
              position: Tween(
                begin: const Offset(0, -1.2),
                end: Offset.zero,
              ).animate(CurvedAnimation(parent: _c, curve: Curves.easeOutCubic)),
              child: FadeTransition(
                opacity: _c,
                child: Material(
                  color: c.surface,
                  elevation: 6,
                  shadowColor: Colors.black26,
                  borderRadius: BorderRadius.circular(16),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    child: Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(color: tone.withValues(alpha: 0.14), shape: BoxShape.circle),
                          child: Icon(widget.success ? Icons.check_rounded : Icons.close_rounded, size: 18, color: tone),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            widget.message,
                            style: TextStyle(
                              fontFamily: 'DM Sans',
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: c.inkStrong,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
