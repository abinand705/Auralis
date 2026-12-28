import 'package:flutter/material.dart';

class AuralisColors {
  static const Color background = Color(0xFF0E1110);
  static const Color surface = Color(0xFF1A1E1C);
  static const Color surfaceElevated = Color(0xFF222825);
  static const Color mint = Color(0xFF7AD896);
  static const Color mintHover = Color(0xFF8FE0A7);
  static const Color mintInk = Color(0xFF0A1B10);
  static const Color textPrimary = Color(0xFFEDF2F0);
  static const Color textMuted = Color(0xFF9AA8A1);
  static const Color error = Color(0xFFE57373);
  static const Color border = Color(0x1AFFFFFF); // rgba(255,255,255,0.10)
}

class AuralisTheme {
  static ThemeData get dark {
    const colorScheme = ColorScheme.dark(
      surface: AuralisColors.background,
      primary: AuralisColors.mint,
      onPrimary: AuralisColors.mintInk,
      secondary: AuralisColors.mint,
      onSecondary: AuralisColors.mintInk,
      error: AuralisColors.error,
      onSurface: AuralisColors.textPrimary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: AuralisColors.background,
      splashFactory: InkSparkle.splashFactory,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        foregroundColor: AuralisColors.textPrimary,
      ),
      textTheme: const TextTheme(
        headlineMedium: TextStyle(
          color: AuralisColors.textPrimary,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.6,
        ),
        titleLarge: TextStyle(
          color: AuralisColors.textPrimary,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.3,
        ),
        titleMedium: TextStyle(
          color: AuralisColors.textPrimary,
          fontWeight: FontWeight.w600,
        ),
        bodyMedium: TextStyle(
          color: AuralisColors.textPrimary,
          fontSize: 14,
        ),
        bodySmall: TextStyle(
          color: AuralisColors.textMuted,
          fontSize: 12.5,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AuralisColors.background,
        hintStyle: const TextStyle(color: AuralisColors.textMuted),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AuralisColors.mint, width: 1.4),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: AuralisColors.surfaceElevated,
        contentTextStyle: const TextStyle(
          color: AuralisColors.textPrimary,
          fontSize: 13.5,
          fontWeight: FontWeight.w500,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: AuralisColors.border),
        ),
      ),
    );
  }

  static BoxDecoration glassCard({
    double radius = 22,
    Color color = AuralisColors.surface,
    Color borderColor = AuralisColors.border,
  }) {
    return BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(color: borderColor, width: 1),
      boxShadow: [
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.28),
          blurRadius: 20,
          offset: const Offset(0, 8),
        ),
      ],
    );
  }
}

class CleanScrollBehavior extends ScrollBehavior {
  const CleanScrollBehavior();

  @override
  Widget buildScrollbar(
    BuildContext context,
    Widget child,
    ScrollableDetails details,
  ) {
    return child;
  }
}
