import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../models/paired_pc.dart';
import '../models/transfer_item.dart';
import 'notification_service.dart';
import 'storage_service.dart';

enum ConnectionStateStatus { disconnected, connecting, connected }

class AuralisClient extends ChangeNotifier {
  AuralisClient({
    required this._storage,
    required this._notifications,
  });

  final StorageService _storage;
  final NotificationService _notifications;
  final Dio _dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 4),
      receiveTimeout: const Duration(minutes: 5),
      sendTimeout: const Duration(minutes: 5),
    ),
  );

  PairedPc? _pairedPc;
  ConnectionStateStatus _status = ConnectionStateStatus.disconnected;
  List<TransferItem> _transfers = [];
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _wsSubscription;
  Timer? _reconnectTimer;
  int _reconnectAttempt = 0;
  bool _disposed = false;
  bool _appInForeground = true;

  PairedPc? get pairedPc => _pairedPc;
  ConnectionStateStatus get status => _status;
  bool get isConnected => _status == ConnectionStateStatus.connected;
  List<TransferItem> get transfers => List.unmodifiable(_transfers);

  Future<void> init() async {
    _transfers = await _storage.loadTransfers();
    _pairedPc = await _storage.loadPairedPc();
    notifyListeners();
    if (_pairedPc != null) {
      connect();
    }
  }

  void setAppForeground(bool foreground) {
    _appInForeground = foreground;
    if (foreground && _pairedPc != null && !isConnected) {
      _reconnectAttempt = 0;
      connect();
    }
  }

  Future<bool> verifyReachable(PairedPc pc) async {
    try {
      final resp = await _dio.getUri<dynamic>(
        pc.pingUri(),
        options: Options(
          receiveTimeout: const Duration(seconds: 3),
          sendTimeout: const Duration(seconds: 3),
          validateStatus: (code) => code != null && code < 500,
        ),
      );
      return resp.statusCode != null && resp.statusCode! < 500;
    } catch (_) {
      return false;
    }
  }

  Future<void> pair(PairedPc pc) async {
    _pairedPc = pc;
    _reconnectAttempt = 0;
    await _storage.savePairedPc(pc);
    notifyListeners();
    connect();
  }

  Future<void> unpair() async {
    _disconnectInternal();
    _pairedPc = null;
    _status = ConnectionStateStatus.disconnected;
    await _storage.clearPairedPc();
    notifyListeners();
  }

  void connect() {
    final pc = _pairedPc;
    if (pc == null || _disposed) return;

    _disconnectInternal();
    _status = ConnectionStateStatus.connecting;
    notifyListeners();

    try {
      final channel = WebSocketChannel.connect(pc.wsUri);
      _channel = channel;

      unawaited(
        channel.ready.then((_) {
          if (_channel == channel && !_disposed) {
            _reconnectAttempt = 0;
            _status = ConnectionStateStatus.connected;
            notifyListeners();
          }
        }).catchError((_) {
          if (_channel == channel && !_disposed) {
            _handleSocketClosed();
          }
        }),
      );

      _wsSubscription = channel.stream.listen(
        (event) {
          if (_status != ConnectionStateStatus.connected) {
            _reconnectAttempt = 0;
            _status = ConnectionStateStatus.connected;
            notifyListeners();
          }
          _handleIncomingMessage(event);
        },
        onError: (_) => _handleSocketClosed(),
        onDone: _handleSocketClosed,
        cancelOnError: true,
      );
    } catch (_) {
      _handleSocketClosed();
    }
  }

  void reconnectNow() {
    _reconnectAttempt = 0;
    connect();
  }

  void _disconnectInternal() {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _wsSubscription?.cancel();
    _wsSubscription = null;
    _channel?.sink.close();
    _channel = null;
  }

  void _handleSocketClosed() {
    if (_disposed) return;
    _wsSubscription?.cancel();
    _wsSubscription = null;
    _channel = null;

    if (_status != ConnectionStateStatus.disconnected) {
      _status = ConnectionStateStatus.disconnected;
      notifyListeners();
    }

    if (_pairedPc == null) return;

    // Exponential backoff reconnect (1s, 2s, 4s, 8s, capped at 20s).
    final seconds = min(20, pow(2, min(_reconnectAttempt, 4)).toInt());
    _reconnectAttempt += 1;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(Duration(seconds: seconds), () {
      if (!_disposed && _pairedPc != null) {
        connect();
      }
    });
  }

  void _sendAck({required String id, required String status}) {
    final sink = _channel?.sink;
    if (sink == null) return;
    try {
      sink.add(jsonEncode({
        'type': 'ack',
        'id': id,
        'status': status,
      }));
    } catch (_) {
      // Ignore if socket dropped mid-ACK.
    }
  }

  void _handleIncomingMessage(dynamic raw) {
    if (raw is! String) return;
    Map<String, dynamic> msg;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      msg = decoded;
    } catch (_) {
      return;
    }

    final type = (msg['type'] as String? ?? '').toLowerCase();
    final id = msg['id'] as String? ??
        DateTime.now().microsecondsSinceEpoch.toString();

    if (type == 'ping') {
      _channel?.sink.add(jsonEncode({'type': 'pong'}));
      return;
    }

    if (type == 'text' || type == 'url') {
      final content = (msg['content'] as String? ?? '').trim();
      if (content.isEmpty) return;
      final isUrl = type == 'url' || _isHttpUrl(content);
      unawaited(_handleIncomingText(id: id, content: content, isUrl: isUrl));
      return;
    }

    if (type == 'file') {
      final fileId = msg['fileId'] as String? ?? id;
      final fileName = msg['fileName'] as String? ?? 'file';
      final size = (msg['size'] as num?)?.toInt() ?? 0;
      unawaited(_downloadIncomingFile(
        ackId: id,
        fileId: fileId,
        fileName: fileName,
        expectedSize: size,
      ));
    }
  }

  Future<void> _handleIncomingText({
    required String id,
    required String content,
    required bool isUrl,
  }) async {
    final item = TransferItem(
      id: id,
      title: content.length > 64 ? '${content.substring(0, 64)}…' : content,
      subtitle: isUrl ? 'Link received' : 'Copied to clipboard',
      direction: TransferDirection.received,
      kind: isUrl ? TransferKind.link : TransferKind.text,
      sizeBytes: utf8.encode(content).length,
      progress: 1.0,
      status: TransferStatus.completed,
      rawText: content,
      timestamp: DateTime.now(),
    );

    _upsertTransfer(item);
    await _storage.saveTransfers(_transfers);

    if (_appInForeground) {
      await Clipboard.setData(ClipboardData(text: content));
    }
    await _notifications.showIncomingText(content: content, isUrl: isUrl);
    _sendAck(id: id, status: 'done');
  }

  Future<Directory> _resolveDownloadsDir() async {
    if (Platform.isAndroid) {
      final publicDownloads = Directory('/storage/emulated/0/Download/Auralis');
      try {
        if (!await publicDownloads.exists()) {
          await publicDownloads.create(recursive: true);
        }
        return publicDownloads;
      } catch (_) {
        // Fallback to app-specific external downloads folder.
      }
    }
    final base = await getExternalStorageDirectory() ??
        await getApplicationDocumentsDirectory();
    final dir = Directory('${base.path}/Auralis');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  String _uniquePath(Directory dir, String fileName) {
    final sanitized = fileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    final candidate = File('${dir.path}/$sanitized');
    if (!candidate.existsSync()) return candidate.path;

    final dot = sanitized.lastIndexOf('.');
    final stem = dot > 0 ? sanitized.substring(0, dot) : sanitized;
    final ext = dot > 0 ? sanitized.substring(dot) : '';
    for (var i = 1; i < 1000; i++) {
      final next = File('${dir.path}/${stem}_$i$ext');
      if (!next.existsSync()) return next.path;
    }
    return '${dir.path}/${DateTime.now().millisecondsSinceEpoch}_$sanitized';
  }

  Future<void> _downloadIncomingFile({
    required String ackId,
    required String fileId,
    required String fileName,
    required int expectedSize,
  }) async {
    final pc = _pairedPc;
    if (pc == null) return;

    final item = TransferItem(
      id: ackId,
      title: fileName,
      direction: TransferDirection.received,
      kind: TransferKind.file,
      sizeBytes: expectedSize,
      progress: 0.0,
      status: TransferStatus.inProgress,
      timestamp: DateTime.now(),
    );
    _upsertTransfer(item);

    try {
      final dir = await _resolveDownloadsDir();
      final savePath = _uniquePath(dir, fileName);

      await _dio.downloadUri(
        pc.downloadUri(fileId),
        savePath,
        onReceiveProgress: (received, total) {
          final effectiveTotal = total > 0 ? total : expectedSize;
          final pct = effectiveTotal > 0
              ? (received / effectiveTotal).clamp(0.0, 0.99)
              : 0.5;
          _updateTransfer(
            ackId,
            (t) => t.copyWith(progress: pct, sizeBytes: effectiveTotal),
          );
        },
      );

      final actualSize = await File(savePath).length();
      _updateTransfer(
        ackId,
        (t) => t.copyWith(
          progress: 1.0,
          sizeBytes: actualSize,
          status: TransferStatus.completed,
          localPath: savePath,
        ),
      );
      await _storage.saveTransfers(_transfers);
      await _notifications.showIncomingFile(
        fileName: fileName,
        filePath: savePath,
      );
      _sendAck(id: ackId, status: 'done');
    } catch (e) {
      _updateTransfer(
        ackId,
        (t) => t.copyWith(
          status: TransferStatus.failed,
          subtitle: 'Download failed',
        ),
      );
      _sendAck(id: ackId, status: 'error');
    }
  }

  Future<bool> sendFile(
    String filePath, {
    String? displayName,
    bool isPhoto = false,
    void Function(double progress)? onProgress,
  }) async {
    final pc = _pairedPc;
    if (pc == null) return false;

    final file = File(filePath);
    if (!await file.exists()) return false;

    final fileName = displayName ?? file.uri.pathSegments.last;
    final size = await file.length();
    final id = DateTime.now().microsecondsSinceEpoch.toString();

    _upsertTransfer(
      TransferItem(
        id: id,
        title: fileName,
        direction: TransferDirection.sent,
        kind: isPhoto ? TransferKind.photo : TransferKind.file,
        sizeBytes: size,
        progress: 0.0,
        status: TransferStatus.inProgress,
        localPath: filePath,
        timestamp: DateTime.now(),
      ),
    );

    try {
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(filePath, filename: fileName),
      });

      await _dio.postUri<dynamic>(
        pc.uploadUri(),
        data: formData,
        onSendProgress: (sent, total) {
          final pct = total > 0 ? (sent / total).clamp(0.0, 0.99) : 0.5;
          onProgress?.call(pct);
          _updateTransfer(id, (t) => t.copyWith(progress: pct));
        },
      );

      onProgress?.call(1.0);
      _updateTransfer(
        id,
        (t) => t.copyWith(
          progress: 1.0,
          status: TransferStatus.completed,
        ),
      );
      await _storage.saveTransfers(_transfers);
      return true;
    } catch (_) {
      _updateTransfer(
        id,
        (t) => t.copyWith(
          status: TransferStatus.failed,
          subtitle: 'Could not reach PC',
        ),
      );
      return false;
    }
  }

  Future<bool> sendText(String rawContent) async {
    final pc = _pairedPc;
    final content = rawContent.trim();
    if (pc == null || content.isEmpty) return false;

    final isUrl = _isHttpUrl(content);
    final id = DateTime.now().microsecondsSinceEpoch.toString();

    _upsertTransfer(
      TransferItem(
        id: id,
        title: content.length > 64 ? '${content.substring(0, 64)}…' : content,
        subtitle: isUrl ? 'Link sent to PC' : 'Text sent to PC',
        direction: TransferDirection.sent,
        kind: isUrl ? TransferKind.link : TransferKind.text,
        sizeBytes: utf8.encode(content).length,
        progress: 0.25,
        status: TransferStatus.inProgress,
        rawText: content,
        timestamp: DateTime.now(),
      ),
    );

    try {
      await _dio.postUri<dynamic>(
        pc.textUri(),
        data: {
          'type': isUrl ? 'url' : 'text',
          'content': content,
        },
        options: Options(contentType: Headers.jsonContentType),
      );

      _updateTransfer(
        id,
        (t) => t.copyWith(
          progress: 1.0,
          status: TransferStatus.completed,
        ),
      );
      await _storage.saveTransfers(_transfers);
      return true;
    } catch (_) {
      _updateTransfer(
        id,
        (t) => t.copyWith(
          status: TransferStatus.failed,
          subtitle: 'Could not reach PC',
        ),
      );
      return false;
    }
  }

  void _upsertTransfer(TransferItem item) {
    final idx = _transfers.indexWhere((t) => t.id == item.id);
    if (idx >= 0) {
      _transfers[idx] = item;
    } else {
      _transfers.insert(0, item);
    }
    notifyListeners();
  }

  void _updateTransfer(
    String id,
    TransferItem Function(TransferItem current) updater,
  ) {
    final idx = _transfers.indexWhere((t) => t.id == id);
    if (idx < 0) return;
    _transfers[idx] = updater(_transfers[idx]);
    notifyListeners();
  }

  bool _isHttpUrl(String value) {
    if (value.contains(RegExp(r'\s'))) return false;
    final lower = value.toLowerCase();
    return lower.startsWith('http://') || lower.startsWith('https://');
  }

  @override
  void dispose() {
    _disposed = true;
    _disconnectInternal();
    _dio.close();
    super.dispose();
  }
}
