import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:web_socket_channel/web_socket_channel.dart';

import '../../models/paired_pc.dart';

enum WsConnectionStatus { disconnected, connecting, connected }

class WsIncomingEvent {
  const WsIncomingEvent({
    required this.type,
    this.status,
    this.pcName,
    this.data,
  });

  /// One of: "status" | "welcome" | "text" | "url" | "file" | "media" | "volume_status" | "todos_sync" | "raw"
  final String type;
  final WsConnectionStatus? status;
  final String? pcName;
  final Map<String, dynamic>? data;
}

class AuralisWsClient {
  final StreamController<WsIncomingEvent> _eventController =
      StreamController<WsIncomingEvent>.broadcast();

  PairedPc? _pc;
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _sub;
  Timer? _reconnectTimer;
  int _attempt = 0;
  bool _disposed = false;
  WsConnectionStatus _status = WsConnectionStatus.disconnected;
  String? _verifiedPcName;
  int _lastVolume = 50;
  bool _lastMuted = false;
  List<Map<String, dynamic>>? _lastTodos;

  Stream<WsIncomingEvent> get events => _eventController.stream;
  WsConnectionStatus get status => _status;
  bool get isConnected => _status == WsConnectionStatus.connected;
  String? get verifiedPcName => _verifiedPcName;
  int get lastVolume => _lastVolume;
  bool get lastMuted => _lastMuted;
  List<Map<String, dynamic>>? get lastTodos => _lastTodos;

  void connect(PairedPc pc) {
    _pc = pc;
    _attempt = 0;
    _openSocket();
  }

  void disconnect() {
    _pc = null;
    _verifiedPcName = null;
    _closeSocket();
    _emitStatus(WsConnectionStatus.disconnected);
  }

  void _openSocket() {
    final pc = _pc;
    if (pc == null || _disposed || pc.host.isEmpty) return;

    _closeSocket();
    _emitStatus(WsConnectionStatus.connecting);

    try {
      final channel = WebSocketChannel.connect(pc.wsUri);
      _channel = channel;

      unawaited(
        channel.ready.then((_) {
          if (_channel == channel && !_disposed) {
            _attempt = 0;
            _emitStatus(WsConnectionStatus.connected);
          }
        }).catchError((_) {
          if (_channel == channel && !_disposed) {
            _scheduleReconnect();
          }
        }),
      );

      _sub = channel.stream.listen(
        (raw) {
          if (_status != WsConnectionStatus.connected) {
            _attempt = 0;
            _emitStatus(WsConnectionStatus.connected);
          }
          _handleMessage(raw);
        },
        onError: (_) => _scheduleReconnect(),
        onDone: _scheduleReconnect,
        cancelOnError: true,
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _closeSocket() {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _sub?.cancel();
    _sub = null;
    _channel?.sink.close();
    _channel = null;
  }

  void _scheduleReconnect() {
    if (_disposed) return;
    _closeSocket();
    _emitStatus(WsConnectionStatus.disconnected);
    if (_pc == null) return;

    final delaySec = min(15, pow(2, min(_attempt, 4)).toInt());
    _attempt += 1;
    _reconnectTimer = Timer(Duration(seconds: delaySec), () {
      if (!_disposed && _pc != null) _openSocket();
    });
  }

  void _emitStatus(WsConnectionStatus next) {
    _status = next;
    if (!_eventController.isClosed) {
      _eventController.add(
        WsIncomingEvent(
          type: 'status',
          status: next,
          pcName: _verifiedPcName ?? _pc?.pcName,
        ),
      );
    }
  }

  void _handleMessage(dynamic raw) {
    if (raw is! String) return;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final type = (decoded['type'] as String? ?? 'raw').toLowerCase();

      if (type == 'welcome') {
        final name = (decoded['pcName'] as String? ?? '').trim();
        if (name.isNotEmpty) {
          _verifiedPcName = name;
        }
        _eventController.add(
          WsIncomingEvent(type: 'welcome', pcName: _verifiedPcName, data: decoded),
        );
        return;
      }

      if (type == 'ping') {
        _sendJson({'type': 'pong'});
        return;
      }

      if (type == 'volume_status') {
        final lvl = (decoded['level'] as num?)?.round();
        if (lvl != null) _lastVolume = lvl.clamp(0, 100);
        if (decoded['muted'] is bool) _lastMuted = decoded['muted'] as bool;
      } else if (type == 'todos_sync' && decoded['items'] is List) {
        _lastTodos = (decoded['items'] as List)
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      }

      _eventController.add(WsIncomingEvent(type: type, data: decoded));
    } catch (_) {
      // Ignore malformed frame.
    }
  }

  bool _sendJson(Map<String, dynamic> payload) {
    final sink = _channel?.sink;
    if (sink == null || _status != WsConnectionStatus.connected) return false;
    try {
      sink.add(jsonEncode(payload));
      return true;
    } catch (_) {
      return false;
    }
  }

  bool sendClipboard(String text) =>
      _sendJson({'type': 'clipboard', 'text': text});

  bool sendMediaAction(String action) =>
      _sendJson({'type': 'media', 'action': action});

  bool sendVolume(int value) => _sendJson({
        'type': 'media',
        'action': 'set_volume',
        'value': value.clamp(0, 100),
      });

  bool sendPcAction(String action) =>
      _sendJson({'type': 'pc_action', 'action': action});

  bool sendKey(String code) => _sendJson({'type': 'key', 'code': code});

  bool sendMouseMove(double dx, double dy) => _sendJson({
        'type': 'mouse_move',
        'dx': dx,
        'dy': dy,
      });

  bool sendMouseClick() => _sendJson({'type': 'mouse_click'});

  bool sendTodosSync(List<Map<String, dynamic>> items) =>
      _sendJson({'type': 'todos_sync', 'items': items});

  bool sendBattery(int pct, bool charging) => _sendJson({
        'type': 'battery',
        'pct': pct.clamp(0, 100),
        'charging': charging,
      });

  bool sendNote(String text) =>
      _sendJson({'type': 'notes_sync', 'text': text});

  bool sendAck(String id, String status) =>
      _sendJson({'type': 'ack', 'id': id, 'status': status});

  void dispose() {
    _disposed = true;
    _closeSocket();
    _eventController.close();
  }
}
