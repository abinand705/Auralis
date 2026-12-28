import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:open_filex/open_filex.dart';
import 'package:url_launcher/url_launcher.dart';

class NotificationService {
  NotificationService._();
  static final NotificationService instance = NotificationService._();

  static const String _channelId = 'auralis_link_transfers';
  static const String _channelName = 'Auralis Link Transfers';
  static const String _actionOpen = 'auralis_open';
  static const String _actionCopy = 'auralis_copy';

  final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  bool _initialized = false;

  Future<void> init() async {
    if (_initialized) return;

    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidInit);

    await _plugin.initialize(
      settings: settings,
      onDidReceiveNotificationResponse: _handleResponse,
    );

    final androidPlugin = _plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    await androidPlugin?.requestNotificationsPermission();

    _initialized = true;
  }

  Future<void> _handleResponse(NotificationResponse response) async {
    final payload = response.payload ?? '';
    if (payload.isEmpty) return;

    final sep = payload.indexOf('|');
    if (sep <= 0) return;
    final kind = payload.substring(0, sep);
    final value = payload.substring(sep + 1);

    if (response.actionId == _actionCopy || kind == 'text') {
      await Clipboard.setData(ClipboardData(text: value));
      return;
    }

    if (kind == 'file') {
      await OpenFilex.open(value);
    } else if (kind == 'url') {
      final uri = Uri.tryParse(value);
      if (uri != null) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    }
  }

  Future<void> showIncomingFile({
    required String fileName,
    required String filePath,
  }) async {
    await init();
    const details = NotificationDetails(
      android: AndroidNotificationDetails(
        _channelId,
        _channelName,
        importance: Importance.high,
        priority: Priority.high,
        actions: [
          AndroidNotificationAction(
            _actionOpen,
            'Open',
            showsUserInterface: true,
          ),
        ],
      ),
    );

    await _plugin.show(
      id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
      title: 'Received from PC',
      body: fileName,
      notificationDetails: details,
      payload: 'file|$filePath',
    );
  }

  Future<void> showIncomingText({
    required String content,
    required bool isUrl,
  }) async {
    await init();
    final details = NotificationDetails(
      android: AndroidNotificationDetails(
        _channelId,
        _channelName,
        importance: Importance.high,
        priority: Priority.high,
        actions: [
          const AndroidNotificationAction(
            _actionCopy,
            'Copy',
            showsUserInterface: true,
          ),
          if (isUrl)
            const AndroidNotificationAction(
              _actionOpen,
              'Open',
              showsUserInterface: true,
            ),
        ],
      ),
    );

    await _plugin.show(
      id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
      title: isUrl ? 'Link from PC' : 'Text from PC',
      body: content.length > 140 ? '${content.substring(0, 140)}…' : content,
      notificationDetails: details,
      payload: '${isUrl ? 'url' : 'text'}|$content',
    );
  }
}
