import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../models/paired_pc.dart';

class AppPreferences {
  const AppPreferences({
    this.receiveDir,
    this.autoConnectWifi = true,
    this.autoOpenLinks = false,
    this.shareBattery = false,
    this.keepScreenAwake = false,
    this.themeMode = 'system',
  });

  final String? receiveDir;
  final bool autoConnectWifi;
  final bool autoOpenLinks;
  final bool shareBattery;
  final bool keepScreenAwake;
  final String themeMode; // "system" | "light" | "dark"

  AppPreferences copyWith({
    String? receiveDir,
    bool clearReceiveDir = false,
    bool? autoConnectWifi,
    bool? autoOpenLinks,
    bool? shareBattery,
    bool? keepScreenAwake,
    String? themeMode,
  }) =>
      AppPreferences(
        receiveDir: clearReceiveDir ? null : (receiveDir ?? this.receiveDir),
        autoConnectWifi: autoConnectWifi ?? this.autoConnectWifi,
        autoOpenLinks: autoOpenLinks ?? this.autoOpenLinks,
        shareBattery: shareBattery ?? this.shareBattery,
        keepScreenAwake: keepScreenAwake ?? this.keepScreenAwake,
        themeMode: themeMode ?? this.themeMode,
      );

  Map<String, dynamic> toJson() => {
        if (receiveDir != null && receiveDir!.isNotEmpty)
          'receiveDir': receiveDir,
        'autoConnectWifi': autoConnectWifi,
        'autoOpenLinks': autoOpenLinks,
        'shareBattery': shareBattery,
        'keepScreenAwake': keepScreenAwake,
        'themeMode': themeMode,
      };

  factory AppPreferences.fromJson(Map<String, dynamic> json) => AppPreferences(
        receiveDir: (json['receiveDir'] as String?)?.trim().isNotEmpty == true
            ? (json['receiveDir'] as String).trim()
            : null,
        autoConnectWifi: json['autoConnectWifi'] as bool? ?? true,
        autoOpenLinks: json['autoOpenLinks'] as bool? ?? false,
        shareBattery: json['shareBattery'] as bool? ?? false,
        keepScreenAwake: json['keepScreenAwake'] as bool? ?? false,
        themeMode: json['themeMode'] as String? ?? 'system',
      );
}

class TransferHistoryEntry {
  const TransferHistoryEntry({
    required this.id,
    required this.fileName,
    required this.fileSize,
    required this.direction,
    required this.status,
    required this.timestamp,
    this.localPath,
  });

  final String id;
  final String fileName;
  final int fileSize;
  final String direction; // "sent" | "received"
  final String status; // "completed" | "failed"
  final String timestamp;
  final String? localPath;

  Map<String, dynamic> toJson() => {
        'id': id,
        'fileName': fileName,
        'fileSize': fileSize,
        'direction': direction,
        'status': status,
        'timestamp': timestamp,
        if (localPath != null) 'localPath': localPath,
      };

  factory TransferHistoryEntry.fromJson(Map<String, dynamic> json) =>
      TransferHistoryEntry(
        id: (json['id'] as String? ??
                DateTime.now().microsecondsSinceEpoch.toString())
            .trim(),
        fileName: (json['fileName'] as String? ??
                json['name'] as String? ??
                'File')
            .trim(),
        fileSize: (json['fileSize'] as num?)?.toInt() ?? 0,
        direction: json['direction'] as String? ?? 'sent',
        status: json['status'] as String? ?? 'completed',
        timestamp: json['timestamp'] as String? ??
            json['timestampIso'] as String? ??
            DateTime.now().toIso8601String(),
        localPath: json['localPath'] as String?,
      );
}

class TodoItem {
  const TodoItem({
    required this.id,
    required this.title,
    this.completed = false,
  });

  final String id;
  final String title;
  final bool completed;

  TodoItem copyWith({String? id, String? title, bool? completed}) => TodoItem(
        id: id ?? this.id,
        title: title ?? this.title,
        completed: completed ?? this.completed,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'completed': completed,
      };

  factory TodoItem.fromJson(Map<String, dynamic> json) => TodoItem(
        id: (json['id'] as String? ??
                DateTime.now().microsecondsSinceEpoch.toString())
            .trim(),
        title: (json['title'] as String? ?? '').trim(),
        completed: json['completed'] as bool? ?? false,
      );
}

class LocalPrefs {
  static const String _pairedPcKey = 'auralis_link_paired_pc';
  static const String _historyKey = 'transfer_history';
  static const String _prefsKey = 'auralis_link_preferences';
  static const String _todosKey = 'auralis_mini_todos';

  Future<void> savePairedPc(PairedPc pc) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_pairedPcKey, pc.toRawJson());
  }

  Future<PairedPc?> loadPairedPc() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_pairedPcKey);
    if (raw == null || raw.trim().isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return PairedPc.fromJson(decoded);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<void> clearPairedPc() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_pairedPcKey);
  }

  Future<AppPreferences> loadPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_prefsKey);
    if (raw == null || raw.trim().isEmpty) return const AppPreferences();
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return AppPreferences.fromJson(decoded);
      }
      return const AppPreferences();
    } catch (_) {
      return const AppPreferences();
    }
  }

  Future<void> savePrefs(AppPreferences value) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefsKey, jsonEncode(value.toJson()));
  }

  Future<List<TransferHistoryEntry>> loadHistory() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_historyKey);
    if (raw == null || raw.trim().isEmpty) return [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map<String, dynamic>>()
            .map(TransferHistoryEntry.fromJson)
            .toList();
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  Future<List<TransferHistoryEntry>> addHistory(
    TransferHistoryEntry entry,
  ) async {
    final prefs = await SharedPreferences.getInstance();
    final current = await loadHistory();
    final next = [entry, ...current].take(50).toList();
    await prefs.setString(
      _historyKey,
      jsonEncode(next.map((e) => e.toJson()).toList()),
    );
    return next;
  }

  Future<void> clearHistory() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_historyKey);
  }

  Future<List<TodoItem>> loadTodos() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_todosKey);
    if (raw == null || raw.trim().isEmpty) return [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map>()
            .map((e) => TodoItem.fromJson(Map<String, dynamic>.from(e)))
            .where((t) => t.title.isNotEmpty)
            .toList();
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  Future<void> saveTodos(List<TodoItem> items) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _todosKey,
      jsonEncode(items.map((e) => e.toJson()).toList()),
    );
  }
}
