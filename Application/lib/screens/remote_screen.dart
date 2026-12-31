import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/network/ws_client.dart';
import '../core/storage/local_prefs.dart';
import '../core/theme/auralis_theme.dart';
import '../widgets/glass_card.dart';

class RemoteScreen extends StatefulWidget {
  const RemoteScreen({
    super.key,
    required this.wsClient,
    required this.prefs,
    required this.isConnected,
  });

  final AuralisWsClient wsClient;
  final LocalPrefs prefs;
  final bool isConnected;

  @override
  State<RemoteScreen> createState() => _RemoteScreenState();
}

class _RemoteScreenState extends State<RemoteScreen>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;
  final TextEditingController _noteController = TextEditingController();
  final TextEditingController _todoController = TextEditingController();

  StreamSubscription<WsIncomingEvent>? _wsSub;
  Timer? _volumeThrottle;
  Timer? _mouseThrottle;
  double _pendingDx = 0;
  double _pendingDy = 0;

  double _volume = 50;
  bool _isDraggingVolume = false;
  bool _muted = false;
  bool _trackpadOpen = false;
  List<TodoItem> _todos = [];

  @override
  void initState() {
    super.initState();
    _volume = widget.wsClient.lastVolume.toDouble();
    _muted = widget.wsClient.lastMuted;
    _initTodosAndWs();
  }

  Future<void> _initTodosAndWs() async {
    final saved = await widget.prefs.loadTodos();
    if (mounted) {
      setState(() {
        final wsTodos = widget.wsClient.lastTodos;
        if (wsTodos != null) {
          _todos = wsTodos
              .map(TodoItem.fromJson)
              .where((t) => t.title.isNotEmpty)
              .toList();
        } else {
          _todos = saved;
        }
      });
    }

    _wsSub = widget.wsClient.events.listen((event) {
      if (!mounted) return;
      if (event.type == 'volume_status' && event.data != null) {
        final lvl = (event.data!['level'] as num?)?.toDouble();
        final muted = event.data!['muted'] as bool?;
        setState(() {
          if (!_isDraggingVolume && lvl != null) {
            _volume = lvl.clamp(0, 100);
          }
          if (muted != null) {
            _muted = muted;
          }
        });
      } else if (event.type == 'todos_sync' &&
          event.data != null &&
          event.data!['items'] is List) {
        final parsed = (event.data!['items'] as List)
            .whereType<Map>()
            .map((e) => TodoItem.fromJson(Map<String, dynamic>.from(e)))
            .where((t) => t.title.isNotEmpty)
            .toList();
        setState(() => _todos = parsed);
        unawaited(widget.prefs.saveTodos(parsed));
      }
    });
  }

  void _showNotConnected() {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Not connected to PC.')),
    );
  }

  void _sendMedia(String action) {
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendMediaAction(action);
    if (!ok) _showNotConnected();
  }

  void _sendPcAction(String action, String label) {
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendPcAction(action);
    if (!mounted) return;
    if (!ok) {
      _showNotConnected();
    } else if (action == 'ping') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Ping sent to PC')),
      );
    } else if (action == 'lock' || action == 'sleep_display') {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$label command sent')),
      );
    }
  }

  void _onVolumeChanged(double value) {
    setState(() {
      _isDraggingVolume = true;
      _volume = value;
    });
    if (_volumeThrottle?.isActive ?? false) return;
    _volumeThrottle = Timer(const Duration(milliseconds: 60), () {
      if (widget.isConnected) {
        widget.wsClient.sendVolume(_volume.round());
      }
    });
  }

  void _onVolumeChangeEnd(double value) {
    _volumeThrottle?.cancel();
    setState(() {
      _isDraggingVolume = false;
      _volume = value;
    });
    if (widget.isConnected) {
      widget.wsClient.sendVolume(value.round());
    }
  }

  void _sendKey(String code) {
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendKey(code);
    if (!ok) _showNotConnected();
  }

  void _onTrackpadPan(DragUpdateDetails details) {
    if (!widget.isConnected) return;
    _pendingDx += details.delta.dx * 1.8;
    _pendingDy += details.delta.dy * 1.8;
    if (_mouseThrottle?.isActive ?? false) return;
    _mouseThrottle = Timer(const Duration(milliseconds: 24), () {
      final dx = _pendingDx;
      final dy = _pendingDy;
      _pendingDx = 0;
      _pendingDy = 0;
      if (dx.abs() >= 0.5 || dy.abs() >= 0.5) {
        widget.wsClient.sendMouseMove(dx, dy);
      }
    });
  }

  void _onTrackpadTap() {
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendMouseClick();
    if (!ok) _showNotConnected();
  }

  void _commitTodos(List<TodoItem> next) {
    setState(() => _todos = next);
    unawaited(widget.prefs.saveTodos(next));
    if (widget.isConnected) {
      widget.wsClient.sendTodosSync(next.map((t) => t.toJson()).toList());
    }
  }

  void _addTodo() {
    final title = _todoController.text.trim();
    if (title.isEmpty) return;
    HapticFeedback.lightImpact();
    final next = [
      TodoItem(
        id: '${DateTime.now().millisecondsSinceEpoch}',
        title: title,
      ),
      ..._todos,
    ];
    _todoController.clear();
    _commitTodos(next);
  }

  void _toggleTodo(String id) {
    HapticFeedback.selectionClick();
    final next = _todos
        .map((t) => t.id == id ? t.copyWith(completed: !t.completed) : t)
        .toList();
    _commitTodos(next);
  }

  void _deleteTodo(String id) {
    HapticFeedback.lightImpact();
    final next = _todos.where((t) => t.id != id).toList();
    _commitTodos(next);
  }

  void _sendNote() {
    final text = _noteController.text.trim();
    if (text.isEmpty) return;
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendNote(text);
    if (!mounted) return;
    if (ok) {
      _noteController.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Note sent to desktop widget')),
      );
    } else {
      _showNotConnected();
    }
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    _volumeThrottle?.cancel();
    _mouseThrottle?.cancel();
    _noteController.dispose();
    _todoController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final enabled = widget.isConnected;
    final palette = AuralisTheme.paletteOf(context);

    return AuralisAmbientBackdrop(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          bottom: false,
          child: ListView(
            physics: const BouncingScrollPhysics(
              parent: AlwaysScrollableScrollPhysics(),
            ),
            padding: const EdgeInsets.fromLTRB(
              18,
              12,
              18,
              AuralisTheme.bottomNavInset,
            ),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Remote',
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 11,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: enabled
                          ? AuralisColors.mintSoft
                          : palette.subtleFill,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: enabled
                            ? AuralisColors.mint.withValues(alpha: 0.3)
                            : palette.glassBorder,
                      ),
                    ),
                    child: Text(
                      enabled ? 'Ready' : 'Disconnected',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: enabled ? AuralisColors.mint : palette.mutedText,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Media Remote Card
              GlassCard(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Media Remote',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed:
                                enabled ? () => _sendMedia('prev') : null,
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 12,
                              ),
                            ),
                            icon: const Icon(
                              Icons.skip_previous_rounded,
                              size: 19,
                            ),
                            label: const Text(
                              'Prev',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                        const SizedBox(width: 14),
                        Material(
                          color: enabled
                              ? AuralisColors.mint
                              : palette.subtleFill,
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: enabled
                                ? () => _sendMedia('play_pause')
                                : null,
                            child: SizedBox(
                              width: 62,
                              height: 62,
                              child: Icon(
                                Icons.play_arrow_rounded,
                                size: 32,
                                color: enabled
                                    ? AuralisColors.mintInk
                                    : palette.mutedText.withValues(alpha: 0.55),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed:
                                enabled ? () => _sendMedia('next') : null,
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 12,
                              ),
                            ),
                            icon: const Icon(Icons.skip_next_rounded, size: 19),
                            label: const Text(
                              'Next',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: palette.subtleFill,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: palette.glassBorder),
                      ),
                      child: Row(
                        children: [
                          IconButton(
                            tooltip: _muted ? 'Unmute' : 'Mute',
                            icon: Icon(
                              _muted || _volume <= 0
                                  ? Icons.volume_off_rounded
                                  : _volume < 50
                                      ? Icons.volume_down_rounded
                                      : Icons.volume_up_rounded,
                              size: 20,
                            ),
                            onPressed: enabled
                                ? () => _sendPcAction('mute', 'Mute')
                                : null,
                          ),
                          Expanded(
                            child: Slider(
                              value: _volume.clamp(0, 100),
                              min: 0,
                              max: 100,
                              onChanged: enabled ? _onVolumeChanged : null,
                              onChangeEnd: enabled ? _onVolumeChangeEnd : null,
                            ),
                          ),
                          SizedBox(
                            width: 42,
                            child: Text(
                              '${_volume.round()}%',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 12,
                                fontFamily: 'monospace',
                                fontWeight: FontWeight.w600,
                                color: palette.mutedText,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // PC Quick Actions 2x2 Frosted Tile Grid
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'PC Controls',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: _ControlTile(
                            icon: Icons.lock_outline_rounded,
                            label: 'Lock PC',
                            enabled: enabled,
                            onTap: () => _sendPcAction('lock', 'Lock PC'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _ControlTile(
                            icon: _muted
                                ? Icons.volume_up_rounded
                                : Icons.volume_off_rounded,
                            label: _muted ? 'Unmute' : 'Mute',
                            active: _muted,
                            enabled: enabled,
                            onTap: () => _sendPcAction('mute', 'Mute'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: _ControlTile(
                            icon: Icons.bedtime_outlined,
                            label: 'Sleep Display',
                            enabled: enabled,
                            onTap: () => _sendPcAction(
                              'sleep_display',
                              'Sleep Display',
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _ControlTile(
                            icon: Icons.notifications_active_outlined,
                            label: 'Ping PC',
                            enabled: enabled,
                            onTap: () => _sendPcAction('ping', 'Ping PC'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // Slide Remote Pill Bar + Collapsible Mini Trackpad
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Slide Remote',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () {
                            HapticFeedback.selectionClick();
                            setState(() => _trackpadOpen = !_trackpadOpen);
                          },
                          icon: Icon(
                            _trackpadOpen
                                ? Icons.expand_less_rounded
                                : Icons.touch_app_outlined,
                            size: 17,
                          ),
                          label: Text(_trackpadOpen ? 'Hide Pad' : 'Trackpad'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: enabled ? () => _sendKey('left') : null,
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 14),
                            ),
                            icon: const Icon(Icons.arrow_back_rounded, size: 18),
                            label: const Text(
                              'Prev Slide',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: enabled ? () => _sendKey('right') : null,
                            style: FilledButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 14),
                            ),
                            icon: const Icon(
                              Icons.arrow_forward_rounded,
                              size: 18,
                            ),
                            label: const Text(
                              'Next Slide',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ],
                    ),
                    AnimatedSize(
                      duration: const Duration(milliseconds: 220),
                      curve: Curves.easeOutCubic,
                      child: _trackpadOpen
                          ? Padding(
                              padding: const EdgeInsets.only(top: 12),
                              child: GestureDetector(
                                onPanUpdate: enabled ? _onTrackpadPan : null,
                                onTap: enabled ? _onTrackpadTap : null,
                                child: Container(
                                  height: 124,
                                  width: double.infinity,
                                  decoration: BoxDecoration(
                                    color: palette.subtleFill,
                                    borderRadius: BorderRadius.circular(18),
                                    border:
                                        Border.all(color: palette.glassBorder),
                                  ),
                                  alignment: Alignment.center,
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Icon(
                                        Icons.touch_app_outlined,
                                        color: palette.mutedText,
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        'Drag to move cursor • Tap to click',
                                        style: Theme.of(context)
                                            .textTheme
                                            .bodySmall,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            )
                          : const SizedBox.shrink(),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // Synced Notes & Checklist Card
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Notes & Checklist',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _noteController,
                            textInputAction: TextInputAction.send,
                            onSubmitted: (_) {
                              if (enabled) _sendNote();
                            },
                            decoration: const InputDecoration(
                              isDense: true,
                              hintText: 'Quick note to PC widget…',
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        FilledButton(
                          onPressed: enabled ? _sendNote : null,
                          style: FilledButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                          ),
                          child: const Text('Send'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Divider(color: palette.divider, height: 1),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _todoController,
                            textInputAction: TextInputAction.done,
                            onSubmitted: (_) => _addTodo(),
                            decoration: const InputDecoration(
                              isDense: true,
                              hintText: 'Add checklist task…',
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: _addTodo,
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                          ),
                          child: const Text('Add'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    if (_todos.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Text(
                          'No checklist items yet.',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      )
                    else
                      ..._todos.map(
                        (item) => Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Row(
                            children: [
                              Checkbox(
                                value: item.completed,
                                onChanged: (_) => _toggleTodo(item.id),
                              ),
                              Expanded(
                                child: Text(
                                  item.title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: item.completed
                                        ? palette.mutedText
                                        : null,
                                    decoration: item.completed
                                        ? TextDecoration.lineThrough
                                        : null,
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: Icon(
                                  Icons.close_rounded,
                                  size: 18,
                                  color: palette.mutedText,
                                ),
                                tooltip: 'Delete task',
                                onPressed: () => _deleteTodo(item.id),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ControlTile extends StatelessWidget {
  const _ControlTile({
    required this.icon,
    required this.label,
    required this.enabled,
    required this.onTap,
    this.active = false,
  });

  final IconData icon;
  final String label;
  final bool enabled;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final fg = active
        ? (isDark ? AuralisColors.mint : const Color(0xFF1A5B32))
        : enabled
            ? Theme.of(context).textTheme.bodyMedium?.color
            : palette.mutedText.withValues(alpha: 0.5);

    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: enabled ? onTap : null,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
          decoration: BoxDecoration(
            color: active ? AuralisColors.mintSoft : palette.subtleFill,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: active
                  ? AuralisColors.mint.withValues(alpha: 0.35)
                  : palette.glassBorder,
            ),
          ),
          child: Column(
            children: [
              Icon(icon, size: 22, color: fg),
              const SizedBox(height: 8),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: fg,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
