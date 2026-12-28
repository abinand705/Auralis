import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/paired_pc.dart';
import '../models/transfer_item.dart';

class StorageService {
  static const String _pairedPcKey = 'auralis_link_paired_pc';
  static const String _transfersKey = 'auralis_link_recent_transfers';
  static const int _maxHistory = 30;

  Future<PairedPc?> loadPairedPc() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_pairedPcKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return PairedPc.fromJson(decoded);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  Future<void> savePairedPc(PairedPc pc) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_pairedPcKey, pc.toRawJson());
  }

  Future<void> clearPairedPc() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_pairedPcKey);
  }

  Future<List<TransferItem>> loadTransfers() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_transfersKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map<String, dynamic>>()
            .map(TransferItem.fromJson)
            .toList();
      }
    } catch (_) {
      return [];
    }
    return [];
  }

  Future<void> saveTransfers(List<TransferItem> items) async {
    final prefs = await SharedPreferences.getInstance();
    final trimmed = items
        .where((item) => item.status != TransferStatus.inProgress)
        .take(_maxHistory)
        .map((item) => item.toJson())
        .toList();
    await prefs.setString(_transfersKey, jsonEncode(trimmed));
  }
}
