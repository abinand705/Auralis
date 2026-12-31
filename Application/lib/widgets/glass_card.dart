import 'dart:ui';

import 'package:flutter/material.dart';

import '../core/theme/auralis_theme.dart';

class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.radius = 24,
    // Keep scrolling cards blur-free by default for locked 60/120 fps on Android.
    this.blur = 0,
    this.color,
    this.borderColor,
    this.onTap,
    this.margin,
    this.clipBehavior = Clip.antiAlias,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final double blur;
  final Color? color;
  final Color? borderColor;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry? margin;
  final Clip clipBehavior;

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final br = BorderRadius.circular(radius);

    Widget content = Container(
      decoration: BoxDecoration(
        color: color ?? palette.glassSurface,
        borderRadius: br,
        border: Border.all(
          color: borderColor ?? palette.glassBorder,
          width: 1,
        ),
        boxShadow: isDark
            ? null
            : [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.035),
                  blurRadius: 18,
                  offset: const Offset(0, 6),
                ),
              ],
      ),
      child: onTap != null
          ? Material(
              color: Colors.transparent,
              child: InkWell(
                borderRadius: br,
                onTap: onTap,
                child: Padding(padding: padding, child: child),
              ),
            )
          : Padding(padding: padding, child: child),
    );

    if (blur > 0) {
      content = BackdropFilter(
        filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
        child: content,
      );
    }

    final clipped = ClipRRect(
      borderRadius: br,
      clipBehavior: clipBehavior,
      child: content,
    );

    if (margin != null) {
      return Padding(padding: margin!, child: clipped);
    }
    return clipped;
  }
}

/// Subtle ambient background wash so frosted-glass cards feel cohesive with the
/// Auralis Windows desktop shell in both dark and light modes.
class AuralisAmbientBackdrop extends StatelessWidget {
  const AuralisAmbientBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final bg = Theme.of(context).scaffoldBackgroundColor;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        gradient: RadialGradient(
          center: const Alignment(0.85, -0.85),
          radius: 1.15,
          colors: [palette.ambientGlow, bg],
          stops: const [0.0, 0.72],
        ),
      ),
      child: child,
    );
  }
}
