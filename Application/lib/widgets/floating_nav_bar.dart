import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/theme/auralis_theme.dart';

class FloatingNavItem {
  const FloatingNavItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
  });

  final IconData icon;
  final IconData activeIcon;
  final String label;
}

class FloatingNavBar extends StatelessWidget {
  const FloatingNavBar({
    super.key,
    required this.selectedIndex,
    required this.onDestinationSelected,
    this.items = defaultItems,
  });

  final int selectedIndex;
  final ValueChanged<int> onDestinationSelected;
  final List<FloatingNavItem> items;

  static const List<FloatingNavItem> defaultItems = [
    FloatingNavItem(
      icon: Icons.swap_vert_rounded,
      activeIcon: Icons.swap_vert_rounded,
      label: 'Drop',
    ),
    FloatingNavItem(
      icon: Icons.settings_remote_outlined,
      activeIcon: Icons.settings_remote_rounded,
      label: 'Remote',
    ),
    FloatingNavItem(
      icon: Icons.tune_rounded,
      activeIcon: Icons.tune_rounded,
      label: 'Settings',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final activeFg = isDark ? AuralisColors.mint : const Color(0xFF1A5B32);
    final count = items.length;
    final clampedIndex = selectedIndex.clamp(0, count - 1);
    final alignX = count > 1 ? -1.0 + (2.0 * clampedIndex / (count - 1)) : 0.0;

    return SafeArea(
      top: false,
      minimum: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(999),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
            child: Container(
              height: 64,
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: palette.navSurface,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: palette.glassBorder, width: 1),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: isDark ? 0.38 : 0.08),
                    blurRadius: 24,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final pillWidth = constraints.maxWidth / count;
                  return Stack(
                    children: [
                      // Single smooth sliding mint pill indicator.
                      AnimatedAlign(
                        duration: const Duration(milliseconds: 280),
                        curve: Curves.easeOutCubic,
                        alignment: Alignment(alignX, 0),
                        child: Container(
                          width: pillWidth,
                          height: double.infinity,
                          decoration: BoxDecoration(
                            color: AuralisColors.mintSoft,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: AuralisColors.mint
                                  .withValues(alpha: isDark ? 0.28 : 0.42),
                              width: 1,
                            ),
                          ),
                        ),
                      ),
                      // Equal-width tab slots (no layout jump during switch).
                      Row(
                        children: List.generate(count, (idx) {
                          final item = items[idx];
                          final selected = idx == clampedIndex;
                          final targetColor =
                              selected ? activeFg : palette.mutedText;

                          return Expanded(
                            child: Material(
                              color: Colors.transparent,
                              child: InkWell(
                                borderRadius: BorderRadius.circular(999),
                                onTap: () {
                                  if (!selected) {
                                    HapticFeedback.selectionClick();
                                    onDestinationSelected(idx);
                                  }
                                },
                                child: Center(
                                  child: TweenAnimationBuilder<Color?>(
                                    duration: const Duration(milliseconds: 200),
                                    curve: Curves.easeOutCubic,
                                    tween: ColorTween(end: targetColor),
                                    builder: (context, color, _) {
                                      return Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          AnimatedScale(
                                            duration: const Duration(
                                              milliseconds: 200,
                                            ),
                                            curve: Curves.easeOutCubic,
                                            scale: selected ? 1.08 : 1.0,
                                            child: Icon(
                                              selected
                                                  ? item.activeIcon
                                                  : item.icon,
                                              size: 20,
                                              color: color,
                                            ),
                                          ),
                                          const SizedBox(width: 6),
                                          Flexible(
                                            child: AnimatedDefaultTextStyle(
                                              duration: const Duration(
                                                milliseconds: 200,
                                              ),
                                              curve: Curves.easeOutCubic,
                                              style: TextStyle(
                                                color: color,
                                                fontWeight: selected
                                                    ? FontWeight.w700
                                                    : FontWeight.w500,
                                                fontSize: 12.5,
                                                letterSpacing: -0.1,
                                              ),
                                              child: Text(
                                                item.label,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                          ),
                                        ],
                                      );
                                    },
                                  ),
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
