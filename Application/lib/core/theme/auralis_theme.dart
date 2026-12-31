import 'package:flutter/material.dart';

class AuralisColors {
  AuralisColors._();

  static const Color mint = Color(0xFF7AD896);
  static const Color mintDeep = Color(0xFF56BD75);
  static const Color mintSoft = Color(0x247AD896);
  static const Color mintInk = Color(0xFF0B110E);

  static const Color darkBg = Color(0xFF0B0F0D);
  static const Color darkGlass = Color(0xC7141A17); // #141A17 @ ~0.78
  static const Color darkText = Color(0xFFF3F6F4);
  static const Color darkMuted = Color(0xFF8FA097);

  static const Color lightBg = Color(0xFFF4F7F5);
  static const Color lightGlass = Color(0xDBFFFFFF); // white @ ~0.86
  static const Color lightText = Color(0xFF111814);
  static const Color lightMuted = Color(0xFF5F7067);

  static const Color warning = Color(0xFFF4B860);
  static const Color danger = Color(0xFFFF5C5C);
}

class AuralisPalette extends ThemeExtension<AuralisPalette> {
  const AuralisPalette({
    required this.glassSurface,
    required this.glassBorder,
    required this.subtleFill,
    required this.mutedText,
    required this.divider,
    required this.navSurface,
    required this.ambientGlow,
  });

  final Color glassSurface;
  final Color glassBorder;
  final Color subtleFill;
  final Color mutedText;
  final Color divider;
  final Color navSurface;
  final Color ambientGlow;

  static const AuralisPalette dark = AuralisPalette(
    glassSurface: AuralisColors.darkGlass,
    glassBorder: Color(0x14FFFFFF), // white @ 0.08
    subtleFill: Color(0x0DFFFFFF), // white @ 0.05
    mutedText: AuralisColors.darkMuted,
    divider: Color(0x12FFFFFF), // white @ 0.07
    navSurface: Color(0xD9121815),
    ambientGlow: Color(0x187AD896),
  );

  static const AuralisPalette light = AuralisPalette(
    glassSurface: AuralisColors.lightGlass,
    glassBorder: Color(0x0F000000), // black @ 0.06
    subtleFill: Color(0x0A000000), // black @ 0.04
    mutedText: AuralisColors.lightMuted,
    divider: Color(0x10000000), // black @ 0.06
    navSurface: Color(0xE8FFFFFF),
    ambientGlow: Color(0x207AD896),
  );

  @override
  AuralisPalette copyWith({
    Color? glassSurface,
    Color? glassBorder,
    Color? subtleFill,
    Color? mutedText,
    Color? divider,
    Color? navSurface,
    Color? ambientGlow,
  }) =>
      AuralisPalette(
        glassSurface: glassSurface ?? this.glassSurface,
        glassBorder: glassBorder ?? this.glassBorder,
        subtleFill: subtleFill ?? this.subtleFill,
        mutedText: mutedText ?? this.mutedText,
        divider: divider ?? this.divider,
        navSurface: navSurface ?? this.navSurface,
        ambientGlow: ambientGlow ?? this.ambientGlow,
      );

  @override
  AuralisPalette lerp(ThemeExtension<AuralisPalette>? other, double t) {
    if (other is! AuralisPalette) return this;
    return AuralisPalette(
      glassSurface: Color.lerp(glassSurface, other.glassSurface, t)!,
      glassBorder: Color.lerp(glassBorder, other.glassBorder, t)!,
      subtleFill: Color.lerp(subtleFill, other.subtleFill, t)!,
      mutedText: Color.lerp(mutedText, other.mutedText, t)!,
      divider: Color.lerp(divider, other.divider, t)!,
      navSurface: Color.lerp(navSurface, other.navSurface, t)!,
      ambientGlow: Color.lerp(ambientGlow, other.ambientGlow, t)!,
    );
  }
}

class AuralisTheme {
  AuralisTheme._();

  static const double bottomNavInset = 104;

  static AuralisPalette paletteOf(BuildContext context) {
    return Theme.of(context).extension<AuralisPalette>() ??
        (Theme.of(context).brightness == Brightness.dark
            ? AuralisPalette.dark
            : AuralisPalette.light);
  }

  static ThemeData dark() => _build(Brightness.dark);
  static ThemeData light() => _build(Brightness.light);

  static ThemeData _build(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final palette = isDark ? AuralisPalette.dark : AuralisPalette.light;
    final bg = isDark ? AuralisColors.darkBg : AuralisColors.lightBg;
    final text = isDark ? AuralisColors.darkText : AuralisColors.lightText;
    final muted = palette.mutedText;

    final scheme = ColorScheme(
      brightness: brightness,
      primary: AuralisColors.mint,
      onPrimary: AuralisColors.mintInk,
      primaryContainer: AuralisColors.mintSoft,
      onPrimaryContainer: isDark ? AuralisColors.mint : const Color(0xFF1A5B32),
      secondary: isDark ? const Color(0xFFA7D9B9) : const Color(0xFF3E7B55),
      onSecondary: isDark ? AuralisColors.mintInk : Colors.white,
      secondaryContainer: palette.subtleFill,
      onSecondaryContainer: text,
      error: AuralisColors.danger,
      onError: Colors.white,
      surface: isDark ? const Color(0xFF141A17) : Colors.white,
      onSurface: text,
      surfaceContainerHighest: palette.subtleFill,
      onSurfaceVariant: muted,
      outline: palette.glassBorder,
      outlineVariant: palette.divider,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: bg,
      extensions: [palette],
      dividerColor: palette.divider,
      dividerTheme: DividerThemeData(
        color: palette.divider,
        thickness: 1,
        space: 1,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        foregroundColor: text,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: text,
          fontSize: 22,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.4,
        ),
      ),
      cardTheme: CardThemeData(
        color: palette.glassSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: BorderSide(color: palette.glassBorder, width: 1),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: isDark ? const Color(0xFF141B17) : Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: BorderSide(color: palette.glassBorder, width: 1),
        ),
        titleTextStyle: TextStyle(
          color: text,
          fontSize: 18,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.2,
        ),
        contentTextStyle: TextStyle(
          color: muted,
          fontSize: 14,
          height: 1.45,
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        elevation: 0,
        backgroundColor:
            isDark ? const Color(0xF01C2621) : const Color(0xF2151E19),
        contentTextStyle: const TextStyle(
          color: Color(0xFFF3F6F4),
          fontSize: 13.5,
          fontWeight: FontWeight.w500,
        ),
        shape: const StadiumBorder(),
        insetPadding: const EdgeInsets.fromLTRB(20, 0, 20, 92),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AuralisColors.mint,
          foregroundColor: AuralisColors.mintInk,
          disabledBackgroundColor: palette.subtleFill,
          disabledForegroundColor: muted.withValues(alpha: 0.6),
          elevation: 0,
          shadowColor: Colors.transparent,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 14,
            letterSpacing: -0.1,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: AuralisColors.mint,
          foregroundColor: AuralisColors.mintInk,
          disabledBackgroundColor: palette.subtleFill,
          disabledForegroundColor: muted.withValues(alpha: 0.6),
          elevation: 0,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 14,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: text,
          disabledForegroundColor: muted.withValues(alpha: 0.5),
          side: BorderSide(color: palette.glassBorder, width: 1),
          backgroundColor: palette.subtleFill,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 13.5,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: isDark ? AuralisColors.mint : const Color(0xFF287846),
          shape: const StadiumBorder(),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 13.5,
          ),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          shape: WidgetStateProperty.all(const StadiumBorder()),
          side: WidgetStateProperty.all(
            BorderSide(color: palette.glassBorder, width: 1),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return AuralisColors.mintSoft;
            }
            return palette.subtleFill;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return isDark ? AuralisColors.mint : const Color(0xFF1A5B32);
            }
            return muted;
          }),
          textStyle: WidgetStateProperty.all(
            const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
          ),
        ),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AuralisColors.mintInk;
          }
          return isDark ? const Color(0xFFB5C3BC) : Colors.white;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AuralisColors.mint;
          }
          return isDark ? const Color(0xFF25302A) : const Color(0xFFD5DDD8);
        }),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AuralisColors.mint;
          }
          return Colors.transparent;
        }),
        checkColor: WidgetStateProperty.all(AuralisColors.mintInk),
        side: BorderSide(color: muted.withValues(alpha: 0.7), width: 1.5),
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: AuralisColors.mint,
        inactiveTrackColor: palette.subtleFill,
        thumbColor: AuralisColors.mint,
        overlayColor: AuralisColors.mintSoft,
        trackHeight: 4,
        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: palette.subtleFill,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 12,
        ),
        hintStyle: TextStyle(color: muted.withValues(alpha: 0.8), fontSize: 13.5),
        labelStyle: TextStyle(color: muted, fontSize: 13.5),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: palette.glassBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: palette.glassBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.mint, width: 1.4),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.danger, width: 1.2),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.danger, width: 1.4),
        ),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: muted,
        textColor: text,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      textTheme: TextTheme(
        titleLarge: TextStyle(
          color: text,
          fontSize: 22,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.4,
        ),
        titleMedium: TextStyle(
          color: text,
          fontSize: 15.5,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.2,
        ),
        bodyMedium: TextStyle(color: text, fontSize: 14),
        bodySmall: TextStyle(color: muted, fontSize: 12.5),
      ),
    );
  }
}
